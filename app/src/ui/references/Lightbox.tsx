/** Full-screen picture viewer (a taped photo print) with prev/next (arrow keys), caption and custom actions. */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { KNIFE, PrintSheet } from '../project/paper';

export interface LightboxItem {
  key: string;
  /** Candidate URLs tried in order. */
  urls: string[];
  title: string;
  caption?: React.ReactNode;
}

/** <img> that walks through candidate URLs until one loads. */
export function FallbackImg(props: { urls: string[]; alt: string; className?: string; lazy?: boolean; onAllFailed?: () => void; style?: React.CSSProperties }) {
  const [idx, setIdx] = useState(0);
  const key = props.urls.join('|');
  useEffect(() => setIdx(0), [key]);
  if (idx >= props.urls.length) return <span className="pp-img-missing" title="Picture not available" style={{ display: 'block', minHeight: 60, ...props.style }} />;
  return (
    <img
      src={props.urls[idx]}
      alt={props.alt}
      className={props.className}
      style={props.style}
      loading={props.lazy ? 'lazy' : undefined}
      decoding="async"
      onError={() => {
        const n = idx + 1;
        setIdx(n);
        if (n >= props.urls.length) props.onAllFailed?.();
      }}
    />
  );
}

export function Lightbox(props: { items: LightboxItem[]; index: number; onIndex: (i: number) => void; onClose: () => void; actions?: (item: LightboxItem, i: number) => React.ReactNode }) {
  const { items, index, onIndex, onClose } = props;
  const item = items[index];
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      else if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [index, items.length, onIndex, onClose]);
  useEffect(() => {
    // preload neighbours
    for (const j of [index - 1, index + 1]) {
      const it = items[j];
      if (it) new Image().src = it.urls[0];
    }
  }, [index, items]);
  if (!item) return null;
  return createPortal(
    <div className="pp-lightbox" onPointerDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label={item.title}>
      <button type="button" className="pp-lightbox-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <button type="button" className="pp-lightbox-nav pp-lightbox-prev" disabled={index <= 0} onClick={() => onIndex(index - 1)} aria-label="Previous">
        ‹
      </button>
      <div className="pp-lightbox-photo pp-sheeted">
        <PrintSheet seed={`lb-${item.key}`} edges={KNIFE} tape="corners" amp={1.5} />
        <FallbackImg key={item.key} urls={item.urls} alt={item.title} />
        <div className="pp-lightbox-cap">
          <strong>{item.title}</strong>
          {item.caption && <div>{item.caption}</div>}
        </div>
      </div>
      <div className="pp-lightbox-bar pp-sheeted">
        <PrintSheet seed="lb-bar" color="var(--ui-panel)" amp={2} />
        <span className="pp-count">
          {index + 1} / {items.length}
        </span>
        {props.actions?.(item, index)}
      </div>
      <button type="button" className="pp-lightbox-nav pp-lightbox-next" disabled={index >= items.length - 1} onClick={() => onIndex(index + 1)} aria-label="Next">
        ›
      </button>
    </div>,
    document.body,
  );
}
