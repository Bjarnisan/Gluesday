/**
 * The Camera section's look picker [RV14]. Collapsed it is ONE card: the current look's picture and name, "Change…"
 * and the small "New variation" button, plus its note lines (own lighting, the white-balance hint, a look this
 * version cannot draw yet). Expanded: the shipped looks under their headings, 3 per row, 96 x 64 pictures, the
 * description as the tooltip; picking one collapses it again (Esc too).
 * Pictures: app/public/capture-thumbs/<THUMB_FILES[mode]>; a missing file shows a hand-drawn paper swatch.
 */
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CaptureMode } from '../../../model/types';
import type { CaptureFeature } from '../../../model/capture';
import type { CaptureCaps } from '../../../render/contracts';
import { hash32, strHash } from '../../kit/paperGeometry';
import { Button, IconButton } from '../../kit';
import { newCaptureVariation, pickCaptureMode, setCapture } from './sceneOps';
import { MODE_META, THUMB_FILES, THUMB_H, THUMB_W, galleryGroups, type CameraLayout, type CameraNote } from './captureUi';

// ------------------------------------------------------------------------------------------ pictures

/** Thumbnails that failed to load this session (not requested again). */
const missing = new Set<CaptureMode>();
const thumbUrl = (m: CaptureMode) => `${import.meta.env.BASE_URL}capture-thumbs/${THUMB_FILES[m]}`;

/** A cut-paper sketch of a little collage card: cream card, red star, green tree. */
function Card(props: { x: number; y: number; w: number; h: number; rot?: number; paper?: string; red?: string; green?: string; trunk?: string; shadow?: string }) {
  const { x, y, w, h } = props;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const s = w / 24;
  return (
    <g transform={`rotate(${props.rot ?? -3} ${cx} ${cy})`}>
      {props.shadow && <rect x={x + 2.2} y={y + 2.6} width={w} height={h} fill={props.shadow} opacity={0.45} />}
      <path d={`M${x + 0.4} ${y}L${x + w} ${y + 0.6}L${x + w - 0.3} ${y + h}L${x} ${y + h - 0.4}Z`} fill={props.paper ?? '#f6f0e1'} />
      <path d={`M${cx} ${y + 4 * s}l${2 * s} ${4.6 * s}l${5 * s} ${0.4 * s}l${-3.8 * s} ${3.3 * s}l${1.2 * s} ${4.9 * s}l${-4.4 * s} ${-2.7 * s}l${-4.4 * s} ${2.7 * s}l${1.2 * s} ${-4.9 * s}l${-3.8 * s} ${-3.3 * s}l${5 * s} ${-0.4 * s}z`} fill={props.red ?? '#c0282d'} />
      <path d={`M${cx - 0.5 * s} ${y + h - 13 * s}l${6 * s} ${9.5 * s}h${-12.3 * s}z`} fill={props.green ?? '#2a7a45'} />
      <rect x={cx - 1.3 * s} y={y + h - 3.6 * s} width={2.4 * s} height={2.2 * s} fill={props.trunk ?? '#6b4226'} />
    </g>
  );
}

/** Seeded speckles (grain, dust, toner). */
function Specks(props: { seed: string; n: number; color: string; r?: number; o?: number; x0?: number; y0?: number; w?: number; h?: number }) {
  const s = strHash(props.seed);
  const { x0 = 0, y0 = 0, w = 96, h = 64 } = props;
  return (
    <g fill={props.color} opacity={props.o ?? 0.5}>
      {Array.from({ length: props.n }, (_, i) => (
        <circle key={i} cx={x0 + hash32(s, i * 3) * w} cy={y0 + hash32(s, i * 3 + 1) * h} r={(props.r ?? 0.5) * (0.5 + hash32(s, i * 3 + 2))} />
      ))}
    </g>
  );
}

function Swatch(props: { mode: CaptureMode }): ReactNode {
  const id = `cs-${props.mode}`;
  switch (props.mode) {
    case 'clean':
      return (
        <>
          <rect width={96} height={64} fill="#efeae0" />
          <Card x={36} y={10} w={24} h={44} rot={0} paper="#ffffff" />
        </>
      );
    case 'camera':
      return (
        <>
          <defs>
            <radialGradient id={id} cx="50%" cy="48%" r="70%">
              <stop offset="0.55" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity="0.55" />
            </radialGradient>
          </defs>
          <rect width={96} height={64} fill="#8a5a34" />
          {[6, 15, 27, 38, 50, 61].map((y) => (
            <path key={y} d={`M0 ${y}q24 -2 48 0t48 1`} stroke="#9b6a40" strokeWidth={3} fill="none" />
          ))}
          <Card x={35} y={9} w={25} h={44} shadow="#1d1006" />
          <rect width={96} height={64} fill={`url(#${id})`} />
        </>
      );
    case 'phone':
      return (
        <>
          <rect width={96} height={64} fill="#c9b79b" />
          <rect x={20} y={2} width={56} height={60} rx={9} fill="#1f2024" />
          <rect x={24} y={7} width={48} height={50} rx={4} fill="#b9b2a8" />
          <Card x={36} y={13} w={22} h={38} paper="#f3f3f6" shadow="#3a3440" />
          <rect x={44} y={3.6} width={8} height={1.6} rx={0.8} fill="#3a3b40" />
        </>
      );
    case 'film':
      return (
        <>
          <rect width={96} height={64} fill="#16110d" />
          <rect x={0} y={9} width={96} height={46} fill="#a8724a" />
          <Card x={36} y={13} w={22} h={38} paper="#f5dfbd" red="#c8432a" green="#3f6b3a" shadow="#3a200f" />
          <Specks seed="film-grain" n={150} color="#2a1a10" r={0.55} o={0.35} y0={9} h={46} />
          <Specks seed="film-grain-w" n={70} color="#fff3dc" r={0.5} o={0.3} y0={9} h={46} />
          {Array.from({ length: 12 }, (_, i) => (
            <g key={i} fill="#e9dcc4">
              <rect x={3 + i * 8} y={2.5} width={4} height={4} rx={0.8} />
              <rect x={3 + i * 8} y={57.5} width={4} height={4} rx={0.8} />
            </g>
          ))}
          <text x={84} y={51} fontSize={4.6} fill="#ff7a1a" fontFamily="monospace" textAnchor="end">
            &apos;98 12 24
          </text>
        </>
      );
    case 'antique':
      return (
        <>
          <rect width={96} height={64} fill="#f1e8d6" />
          <path d="M8 5l4 -1l6 1l5 -1l6 1l7 -1l6 1l7 -1l6 1l6 -1l6 1l7 -1l6 1l4 0v56l-4 1l-6 -1l-7 1l-6 -1l-6 1l-7 -1l-6 1l-7 -1l-6 1l-5 -1l-6 1l-4 -1z" fill="#8b6844" />
          <Card x={36} y={12} w={22} h={39} paper="#dcc39a" red="#5a3e26" green="#3a2a1a" trunk="#2a1d12" />
          <Specks seed="foxing" n={14} color="#8c5a2b" r={1.2} o={0.45} x0={12} y0={8} w={72} h={48} />
        </>
      );
    case 'vhs':
      return (
        <>
          <rect width={96} height={64} fill="#2d3c58" />
          <Card x={36} y={12} w={22} h={40} paper="#e9e6f0" red="#e0404a" green="#2fa070" />
          <rect x={0} y={16} width={96} height={4} fill="#ffffff" opacity={0.18} />
          {Array.from({ length: 16 }, (_, i) => (
            <rect key={i} x={0} y={i * 4} width={96} height={1} fill="#000" opacity={0.12} />
          ))}
          <text x={5} y={9} fontSize={6} fill="#fff" fontFamily="monospace" fontWeight={700}>
            PLAY ▶
          </text>
          <text x={5} y={59} fontSize={5} fill="#fff" fontFamily="monospace">
            DEC 24 1994
          </text>
        </>
      );
    case 'crt':
      return (
        <>
          <rect width={96} height={64} fill="#2b2622" />
          <rect x={12} y={4} width={72} height={56} rx={10} fill="#0c0d10" />
          <rect x={16} y={8} width={64} height={48} rx={8} fill="#24324a" />
          <Card x={37} y={12} w={21} h={39} paper="#dfe8f5" red="#ff5a4d" green="#4dd27a" />
          {Array.from({ length: 24 }, (_, i) => (
            <rect key={i} x={16} y={8 + i * 2} width={64} height={0.8} fill="#000" opacity={0.3} />
          ))}
          <path d="M22 12q10 -3 22 -2" stroke="#fff" strokeWidth={2} opacity={0.18} fill="none" />
        </>
      );
    case 'retro': {
      const px = 4;
      const cells: [number, number, string][] = [];
      for (let y = 3; y < 13; y++) for (let x = 9; x < 15; x++) cells.push([x, y, '#ffffff']);
      [[12, 4], [11, 5], [12, 5], [13, 5], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [11, 7], [13, 7]].forEach(([x, y]) => cells.push([x, y, '#e02020']));
      [[11, 9], [12, 9], [10, 10], [11, 10], [12, 10], [13, 10], [12, 11]].forEach(([x, y]) => cells.push([x, y, '#20a040']));
      return (
        <>
          <rect width={96} height={64} fill="#008080" />
          {cells.map(([x, y, c], i) => (
            <rect key={i} x={x * px} y={y * px} width={px} height={px} fill={c} />
          ))}
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={`s${i}`} x={(15 + (i % 2)) * px} y={(4 + i) * px} width={px} height={px} fill="#000" opacity={0.5} />
          ))}
        </>
      );
    }
    case 'scanner':
      return (
        <>
          <rect width={96} height={64} fill="#f4f4f3" />
          <Card x={36} y={11} w={24} h={42} rot={-1} />
          <rect x={0} y={28} width={96} height={6} fill="#e8f0ff" opacity={0.85} />
          <rect x={0} y={26} width={96} height={10} fill="#cfe0ff" opacity={0.25} />
          <Specks seed="scan-dust" n={9} color="#3a3a3a" r={0.6} o={0.6} />
          <rect x={0} y={60} width={96} height={4} fill="#3a3a3c" />
        </>
      );
    case 'render':
      return (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#c9ccd0" />
              <stop offset="0.55" stopColor="#f2f2f2" />
              <stop offset="1" stopColor="#dadcdf" />
            </linearGradient>
            <radialGradient id={`${id}-s`} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#000" stopOpacity="0.28" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={96} height={64} fill={`url(#${id})`} />
          <ellipse cx={50} cy={55} rx={20} ry={4} fill={`url(#${id}-s)`} />
          <Card x={36} y={10} w={23} h={43} rot={-2} paper="#d9d7d3" red="#bdbab5" green="#c7c4bf" trunk="#b3b0ab" />
        </>
      );
  }
}

/** The hand-drawn paper picture of a look, used when its thumbnail file is missing. */
export const CaptureSwatch = memo(function CaptureSwatch(props: { mode: CaptureMode }) {
  return (
    <svg className="sc-cap-swatch" viewBox={`0 0 ${THUMB_W} ${THUMB_H}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Swatch mode={props.mode} />
    </svg>
  );
});

/** The look's thumbnail (static file), over its paper swatch (shown when the file is missing or still loading). */
export function CaptureThumb(props: { mode: CaptureMode }) {
  const [failed, setFailed] = useState(() => missing.has(props.mode));
  useEffect(() => setFailed(missing.has(props.mode)), [props.mode]);
  return (
    <span className="sc-cap-thumb" aria-hidden>
      <CaptureSwatch mode={props.mode} />
      {!failed && (
        <img
          key={props.mode}
          src={thumbUrl(props.mode)}
          alt=""
          width={THUMB_W}
          height={THUMB_H}
          decoding="async"
          onError={() => {
            missing.add(props.mode);
            setFailed(true);
          }}
        />
      )}
    </span>
  );
}

// ------------------------------------------------------------------------------------------ notes

/** Scrolls to the Mood section's white-balance control (the hint's "change in Mood" link). */
function goToWhiteBalance() {
  const el = document.getElementById('sc-wb') ?? document.querySelector<HTMLElement>('.sc-mood');
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const chip = el?.querySelector<HTMLElement>('[aria-checked="true"]') ?? el?.querySelector<HTMLElement>('button');
  chip?.focus({ preventScroll: true });
}

function Note(props: { n: CameraNote; label: string }) {
  const { n } = props;
  return (
    <p className="sc-cap-note" data-kind={n.kind}>
      <span>{n.text}</span>
      {n.action && (
        <>
          {' '}
          <button
            type="button"
            className="sc-link"
            title={n.action.hint}
            onClick={() => {
              if (n.action?.scrollToMood) goToWhiteBalance();
              else if (n.action?.patch) setCapture(n.action.patch, `${props.label}: My lights`);
            }}
          >
            {n.action.scrollToMood ? `(${n.action.label})` : n.action.label}
          </button>
        </>
      )}
    </p>
  );
}

// ------------------------------------------------------------------------------------------ the gallery

export function CaptureGallery(props: { L: CameraLayout; caps: CaptureCaps; open: boolean; setOpen: (v: boolean) => void }) {
  const { L, caps } = props;
  const groups = galleryGroups(caps.shipped);
  const box = useRef<HTMLDivElement>(null);
  const changeBtn = useRef<HTMLSpanElement>(null);
  const cur = L.stored.mode;
  // focus: the current tile when it opens, "Change…" again when it closes
  const wasOpen = useRef(props.open);
  useEffect(() => {
    if (props.open && !wasOpen.current) box.current?.querySelector<HTMLElement>('.sc-cap-tile.is-active, .sc-cap-tile')?.focus();
    if (!props.open && wasOpen.current) changeBtn.current?.querySelector<HTMLElement>('button')?.focus();
    wasOpen.current = props.open;
  }, [props.open]);
  const pick = (m: CaptureMode) => {
    pickCaptureMode(m, caps.shipped);
    props.setOpen(false);
  };
  const ready = (m: CaptureMode) => caps.ready(m as CaptureFeature);
  return (
    <div className={`sc-cap-gallery ${props.open ? 'is-open' : ''}`} onKeyDown={(e) => e.key === 'Escape' && props.open && (e.stopPropagation(), props.setOpen(false))}>
      <div className="sc-cap-current">
        <CaptureThumb mode={cur} />
        <div className="sc-cap-cur-text">
          <div className="sc-cap-cur-name" title={MODE_META[cur].description}>
            {L.modeName}
            {L.typeName && <span className="sc-cap-cur-type"> · {L.typeName}</span>}
          </div>
          <div className="sc-cap-cur-btns">
            <span ref={changeBtn}>
              <Button size="sm" active={props.open} onClick={() => props.setOpen(!props.open)} title={props.open ? 'Close the list of looks (Esc)' : 'Pick another camera, scanner or look'}>
                {props.open ? 'Close' : 'Change…'}
              </Button>
            </span>
            {L.seeded && <IconButton size="sm" icon="sparkle" label="New variation: a different random pattern of grain, noise, dust and marks" onClick={newCaptureVariation} />}
          </div>
        </div>
      </div>
      {L.notes.map((n, i) => (
        <Note key={i} n={n} label={MODE_META[L.view.mode].name} />
      ))}
      {props.open && (
        <div className="sc-cap-groups" ref={box} role="group" aria-label="Looks">
          {groups.map((g) => (
            <div key={g.id} className="sc-cap-group">
              <div className="sc-cap-head" id={`sc-cap-h-${g.id}`}>
                {g.name}
              </div>
              <div className="sc-cap-tiles" role="group" aria-labelledby={`sc-cap-h-${g.id}`}>
                {g.modes.map((m) => (
                  <Button key={m} className="sc-cap-tile" active={m === cur} seed={`cap-${m}`} title={`${MODE_META[m].name}: ${MODE_META[m].description}`} onClick={() => (m === cur ? props.setOpen(false) : pick(m))}>
                    <CaptureThumb mode={m} />
                    <span className="sc-cap-tile-name">{MODE_META[m].name}</span>
                    {!ready(m) && <span className="sc-cap-prep">Preparing…</span>}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
