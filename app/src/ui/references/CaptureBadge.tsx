/**
 * "Real versus rendered" marks for reference pictures: the capture badge (real photos and scans are
 * solid square stamps with a tick; composites, renders, illustrations, AI images and screenshots are
 * hatched pills with a dashed rim; unlabelled is a grey dotted pill), the "mood only" and
 * "disputed ?" marks, the capture note and per-kind count chips ("Real photos only": RealOnlyToggle.tsx).
 * Badge colours are fixed (not themed): they sit on photos and white print paper, and keep a white
 * rim + shadow so they also read on the dark and light theme panels.
 */
import React from 'react';
import { captureGroup, captureHint, captureLabel, isKnownCapture, realismText, type CaptureCounts, type RefImage } from './library';
import './references.css';

export type CaptureInfo = Pick<RefImage, 'capture' | 'realismUse' | 'captureNote' | 'captureDisputed' | 'disputedNote'>;

const kindClass = (k: string) => (!k ? 'none' : isKnownCapture(k) ? k : 'unknown');

/** Multi-line tooltip: kind, disputed, realism use, capture note. */
export function captureTooltip(img: CaptureInfo): string {
  const lines = [`${captureLabel(img.capture)}: ${captureHint(img.capture)}`];
  if (img.captureDisputed) lines.push(`Disputed: the auditors classified it differently${img.disputedNote ? ` (${img.disputedNote})` : ''}.`);
  const rt = realismText(img);
  if (rt) lines.push(rt);
  if (img.captureNote) lines.push(img.captureNote);
  return lines.join('\n');
}

/** Just the kind chip (optionally with a count): used in badges and legends. */
export function KindChip(props: { kind: string; n?: number; short?: boolean; title?: string; onClick?: () => void; active?: boolean }) {
  const g = captureGroup(props.kind);
  const cls = `rf-cb rf-g-${g} rf-k-${kindClass(props.kind)}${props.active ? ' is-on' : ''}`;
  const body = (
    <>
      {g === 'real' && <i aria-hidden="true">✓</i>}
      {captureLabel(props.kind, props.short)}
      {props.n != null && <b>{props.n}</b>}
    </>
  );
  return props.onClick ? (
    <button type="button" className={cls} title={props.title ?? captureHint(props.kind)} aria-pressed={!!props.active} onClick={props.onClick}>
      {body}
    </button>
  ) : (
    <span className={cls} title={props.title}>
      {body}
    </span>
  );
}

/**
 * The badge stack for one picture. `size="sm"` (thumbnails, mood board) shows only a short kind
 * label; the tooltip always tells the whole story.
 */
export function CaptureBadge(props: { img: CaptureInfo; size?: 'sm' | 'md'; className?: string; style?: React.CSSProperties; inline?: boolean }) {
  const { img } = props;
  const sm = props.size === 'sm';
  return (
    <span
      className={`rf-badges rf-size-${sm ? 'sm' : 'md'}${props.inline ? ' is-inline' : ''} ${props.className ?? ''}`}
      title={captureTooltip(img)}
      style={props.style}
      data-capture={img.capture || 'none'}
      aria-label={`${captureLabel(img.capture)}${img.realismUse === 'mood-only' ? ', mood only' : ''}${img.captureDisputed ? ', disputed' : ''}`}
    >
      <KindChip kind={img.capture} short={sm} />
      {!sm && img.realismUse === 'mood-only' && <span className="rf-cbx rf-mood">mood only</span>}
      {!sm && img.captureDisputed && <span className="rf-cbx rf-disp">disputed ?</span>}
    </span>
  );
}

/** "Why “Real photo”?" fold-out with the realism use and the capture note (nothing if there is nothing to say). */
export function CaptureNote(props: { img: CaptureInfo; open?: boolean }) {
  const { img } = props;
  const rt = realismText(img);
  if (!img.captureNote && !img.captureDisputed && !rt) return null;
  return (
    <details className={`rf-capnote${img.captureDisputed ? ' is-disp' : ''}`} open={props.open}>
      <summary>{img.captureDisputed ? 'Disputed: how was this made?' : `Why “${captureLabel(img.capture)}”?`}</summary>
      {rt && <span className="rf-rt">{rt}</span>}
      {img.disputedNote && <span>{img.disputedNote}</span>}
      {img.captureNote && <span>{img.captureNote}</span>}
    </details>
  );
}

/** Per-kind chips with counts + "45 real · 1 not real" (clicking a chip is optional). */
export function CaptureSummary(props: { counts: CaptureCounts; className?: string }) {
  const c = props.counts;
  if (!c.total) return null;
  return (
    <div className={`rf-summary ${props.className ?? ''}`}>
      {c.kinds.map((k) => (
        <KindChip key={k.kind || '_'} kind={k.kind} n={k.n} title={captureHint(k.kind)} />
      ))}
      <span className="rf-split">
        <span className="rf-real-n">{c.real} real</span> · <span className="rf-other-n">{c.other} not real</span>
        {c.none > 0 && (
          <>
            {' '}
            · <span className="rf-none-n">{c.none} unlabelled</span>
          </>
        )}
        {c.mood > 0 && <> · {c.mood} mood only</>}
        {c.disputed > 0 && <> · {c.disputed} disputed</>}
      </span>
    </div>
  );
}
