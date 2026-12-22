/**
 * Little cut-paper pictures of the 10 rooms (environments), 64x40, static SVG (memoised).
 * Colours from ENVIRONMENTS[].swatch (wall, light, highlight) plus a few fixed paper colours.
 */
import { memo } from 'react';
import type { EnvironmentId } from '../../../model/types';
import { environmentMeta } from '../../../model/sceneData';

function Tree(props: { x: number; y: number; bulbs: string[] }) {
  const { x, y } = props;
  return (
    <g>
      <path d={`M${x} ${y - 20}L${x + 9} ${y - 2}L${x - 9} ${y - 2}Z`} fill="#24603a" />
      <path d={`M${x} ${y - 25}L${x + 6} ${y - 13}L${x - 6} ${y - 13}Z`} fill="#2d7346" />
      <rect x={x - 1.5} y={y - 2} width={3} height={3} fill="#6b4226" />
      {props.bulbs.map((c, i) => (
        <circle key={i} cx={x - 6 + ((i * 5) % 12)} cy={y - 5 - ((i * 7) % 15)} r={1.1} fill={c} />
      ))}
    </g>
  );
}

function Room(props: { id: EnvironmentId }) {
  const [wall, mid, hi] = environmentMeta(props.id).swatch;
  switch (props.id) {
    case 'warm-evening':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={6} y={5} width={18} height={18} fill="#2b3a5c" />
          <rect x={14.5} y={5} width={1} height={18} fill={wall} />
          <rect x={0} y={30} width={64} height={10} fill="#5a3a24" />
          <circle cx={46} cy={13} r={10} fill={hi} opacity={0.35} />
          <path d="M41 17h10l-2.5-7h-5z" fill={mid} />
          <rect x={45.4} y={17} width={1.2} height={13} fill="#3a2a1c" />
        </>
      );
    case 'christmas-evening':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={4} y={5} width={16} height={18} fill="#2b3a5c" />
          <rect x={11.5} y={5} width={1} height={18} fill={wall} />
          <rect x={0} y={30} width={64} height={10} fill="#5a3a24" />
          <circle cx={40} cy={13} r={9} fill={hi} opacity={0.35} />
          <path d="M36 17h8l-2-6h-4z" fill={mid} />
          <rect x={39.4} y={17} width={1.2} height={13} fill="#3a2a1c" />
          <Tree x={54} y={31} bulbs={['#ff5a4d', '#ffd24d', '#5ad27a', '#5aa0ff', '#ffd24d']} />
        </>
      );
    case 'fireside':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={14} y={12} width={30} height={22} fill="#5a4636" />
          <rect x={12} y={10} width={34} height={4} fill="#6e5844" />
          <path d="M19 34v-12a10 8 0 0 1 20 0v12z" fill="#120a06" />
          <path d="M29 33c-5 0-6-4-3-8 1 2 2 2 2 0 0-3 2-5 3-6 0 3 3 4 3 8 0 4-2 6-5 6z" fill={hi} />
          <path d="M29 33c-2 0-3-2-1-4 1 1 2 0 2-1 1 1 2 2 2 3 0 1-1 2-3 2z" fill="#ffe08a" />
          <path d="M12 10q8 4 17 0t17 0" stroke="#2d6a3e" strokeWidth={2.2} fill="none" />
          <rect x={0} y={34} width={64} height={6} fill="#3a2414" />
          <circle cx={29} cy={28} r={13} fill={mid} opacity={0.25} />
        </>
      );
    case 'candles':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={42} y={4} width={16} height={18} fill="#05070c" stroke="#2a1a10" strokeWidth={1.2} />
          <rect x={0} y={29} width={64} height={11} fill="#2a180c" />
          {[18, 27, 34].map((x, i) => (
            <g key={x}>
              <circle cx={x} cy={21 - i * 2} r={7} fill={hi} opacity={0.18} />
              <rect x={x - 2} y={23 - i * 2} width={4} height={8 + i * 2} fill="#efe6d0" />
              <path d={`M${x} ${17 - i * 2}c2 2 2 4 0 5c-2-1-2-3 0-5z`} fill={hi} />
            </g>
          ))}
        </>
      );
    case 'daylight-window':
      return (
        <>
          <rect width={64} height={40} fill={mid} />
          <rect x={8} y={3} width={30} height={26} fill="#dfe9f2" stroke="#ffffff" strokeWidth={2} />
          <rect x={22.4} y={3} width={1.2} height={26} fill="#ffffff" />
          <rect x={8} y={15.4} width={30} height={1.2} fill="#ffffff" />
          <rect x={0} y={31} width={64} height={9} fill={hi} />
          <rect x={46} y={18} width={12} height={13} fill="#8a6a48" />
          <path d="M8 29l-6 11h40l-4-11z" fill="#ffffff" opacity={0.35} />
        </>
      );
    case 'snowy-daylight':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={10} y={3} width={34} height={25} fill="#eef4fc" stroke="#ffffff" strokeWidth={2} />
          <path d="M10 22q8-5 17-1t17-2v9h-34z" fill="#ffffff" />
          <path d="M14 20l3-8 3 8z M33 19l3-9 3 9z" fill="#6f8aa8" />
          {[14, 21, 29, 37, 18, 33, 25].map((x, i) => (
            <circle key={i} cx={x} cy={6 + ((i * 5) % 12)} r={0.9} fill="#ffffff" />
          ))}
          <rect x={0} y={31} width={64} height={9} fill={hi} />
          <rect x={50} y={12} width={1.2} height={19} fill="#5a4a3a" />
          <path d="M46 13h10l-2-5h-6z" fill="#f0c070" />
        </>
      );
    case 'kitchen-morning':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <g fill="#ffffff" opacity={0.6}>
            {Array.from({ length: 16 }, (_, i) => (
              <rect key={i} x={2 + (i % 8) * 7.6} y={18 + Math.floor(i / 8) * 6} width={6.6} height={5} />
            ))}
          </g>
          <rect x={36} y={2} width={22} height={14} fill="#bfe0f5" stroke="#ffffff" strokeWidth={1.6} />
          <circle cx={52} cy={6} r={3} fill="#ffe28a" />
          <path d="M36 16l-14 14h26l10-14z" fill={mid} opacity={0.7} />
          <rect x={0} y={30} width={64} height={10} fill={hi} />
        </>
      );
    case 'studio':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <path d="M14 40v-22q0-8 18-8t18 8v22z" fill={mid} />
          <rect x={3} y={6} width={10} height={13} fill={hi} transform="rotate(-12 8 12)" />
          <rect x={51} y={6} width={10} height={13} fill={hi} opacity={0.75} transform="rotate(12 56 12)" />
          <rect x={22} y={1.5} width={20} height={3} fill={hi} />
          <rect x={7.4} y={19} width={1.2} height={21} fill="#1e2024" />
          <rect x={55.4} y={19} width={1.2} height={21} fill="#1e2024" />
        </>
      );
    case 'scanner':
      return (
        <>
          <rect width={64} height={40} fill={wall} />
          <rect x={4} y={6} width={56} height={28} fill={mid} />
          <rect x={4} y={17} width={56} height={4} fill={hi} />
          <rect x={4} y={16} width={56} height={6} fill={hi} opacity={0.3} />
          <rect x={4} y={34} width={56} height={3} fill="#3a3a3c" />
        </>
      );
    case 'plain':
    default:
      return (
        <>
          <defs>
            <linearGradient id="et-plain" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={hi} />
              <stop offset="1" stopColor={wall} />
            </linearGradient>
          </defs>
          <rect width={64} height={40} fill="url(#et-plain)" />
          <rect x={0} y={30} width={64} height={10} fill={mid} />
        </>
      );
  }
}

export const EnvThumb = memo(function EnvThumb(props: { id: EnvironmentId }) {
  return (
    <svg viewBox="0 0 64 40" preserveAspectRatio="xMidYMid slice" aria-hidden className="sc-env-svg">
      <Room id={props.id} />
    </svg>
  );
});
