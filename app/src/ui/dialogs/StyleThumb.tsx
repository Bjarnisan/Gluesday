/**
 * Small SVG illustrations of each project style, drawn in that style's palette and materials
 * (used by the New Card dialog). OWNER: UI theme agent.
 */
import { useMemo, type ReactElement } from 'react';
import type { ProjectStyle } from '../../model/types';
import { mulberry32 } from '../../util/random';

type P = [number, number];

function jit(pts: P[], amt: number, seed: number): string {
  const r = mulberry32(seed);
  return 'M' + pts.map(([x, y]) => `${(x + (r() - 0.5) * 2 * amt).toFixed(1)} ${(y + (r() - 0.5) * 2 * amt).toFixed(1)}`).join('L') + 'Z';
}
function blob(cx: number, cy: number, rx: number, ry: number, n: number, wob: number, seed: number): string {
  const r = mulberry32(seed);
  const pts: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (r() - 0.5) * 2 * wob;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return jit(pts, 0, seed);
}
function wave(y: number, amp: number, n: number, seed: number, W = 160, H = 112): string {
  const r = mulberry32(seed);
  const pts: P[] = [[0, H + 2]];
  for (let i = 0; i <= n; i++) pts.push([(i / n) * W, y + Math.sin(i * 1.3 + seed) * amp + (r() - 0.5) * amp * 0.8]);
  pts.push([W, H + 2]);
  return jit(pts, 0.3, seed);
}
function tri(cx: number, top: number, w: number, h: number, seed: number, amt = 0.6): string {
  return jit(
    [
      [cx, top],
      [cx + w / 2, top + h],
      [cx - w / 2, top + h],
    ],
    amt,
    seed,
  );
}
function tree(cx: number, top: number, s: number, seed: number, amt = 0.5): string {
  const h = 30 * s;
  return [tri(cx, top, 18 * s, h * 0.45, seed, amt), tri(cx, top + h * 0.22, 24 * s, h * 0.5, seed + 1, amt), tri(cx, top + h * 0.45, 30 * s, h * 0.55, seed + 2, amt)].join('');
}

/** Cut & Glue: two printed photos cut out with scissors (a thin rim of the photo's own background) and block
 *  letters cut from coloured paper, glued flat on a white card: thin, tight contact shadows. */
function CutGlue({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#f6f3ec';
  const [c0, c1, c2] = [s.palette[0] ?? '#c8102e', s.palette[1] ?? '#1f7a4d', s.palette[2] ?? '#1d4e89'];
  const treeD = tree(44, 18, 1.55, 71, 0.35);
  const starD = jit([[44, 11], [46, 16], [51, 16], [47, 19], [48.5, 24], [44, 21], [39.5, 24], [41, 19], [37, 16], [42, 16]], 0.1, 74);
  const letters = ['H', 'E', 'L', 'L', 'O'];
  const cols = [c0, c1, c2];
  return (
    <>
      <defs>
        <filter id="st-sh-cg" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0.5" dy="0.8" stdDeviation="0.5" floodColor="#000" floodOpacity="0.35" />
        </filter>
        <radialGradient id="st-cg-bauble" cx="38%" cy="34%" r="70%">
          <stop offset="0" stopColor="#f07a7a" />
          <stop offset="0.55" stopColor="#c8102e" />
          <stop offset="1" stopColor="#5a0610" />
        </radialGradient>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <g filter="url(#st-sh-cg)">
        {/* photo 1: a tree cut out close, the photo's pale sky as a thin rim */}
        <g transform="rotate(-2 44 52)">
          <path d={treeD} fill="#d6e4ec" stroke="#d6e4ec" strokeWidth="3.4" strokeLinejoin="round" />
          <path d={starD} fill="#d6e4ec" stroke="#d6e4ec" strokeWidth="3.4" strokeLinejoin="round" />
          <path d={jit([[40, 62], [48, 62], [48, 72], [40, 72]], 0.2, 72)} fill="#d6e4ec" stroke="#d6e4ec" strokeWidth="3.4" strokeLinejoin="round" />
          <path d={jit([[41, 62], [47, 62], [47, 71.5], [41, 71.5]], 0.2, 73)} fill="#7a4a2a" />
          <path d={treeD} fill="#2f7a45" />
          <path d={starD} fill="#f2c230" />
          {[[38, 40], [50, 47], [34, 58], [54, 60], [44, 54]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.7" fill={i % 2 ? '#f2c230' : '#e8413f'} />
          ))}
        </g>
        {/* photo 2: a bauble cut out with a thin rim of its backdrop */}
        <g transform="rotate(2 114 50)">
          <circle cx="114" cy="54" r="22" fill="#e9e3d6" />
          <rect x="107.5" y="26" width="13" height="10" rx="1.5" fill="#e9e3d6" />
          <circle cx="114" cy="54" r="19.6" fill="url(#st-cg-bauble)" />
          <rect x="109.5" y="28.5" width="9" height="7" rx="1" fill="#c9a227" />
          <ellipse cx="106" cy="45" rx="6" ry="3.5" fill="#fff" opacity="0.5" transform="rotate(-30 106 45)" />
        </g>
        {/* block letters cut from coloured paper */}
        {letters.map((ch, i) => (
          <text
            key={i}
            x={50 + i * 15}
            y={106}
            textAnchor="middle"
            fontFamily="Anton, Impact, sans-serif"
            fontSize="21"
            fill={cols[i % 3]}
            transform={`rotate(${[-3, 2, -1.5, 2.5, -2][i]} ${50 + i * 15} 98)`}
          >
            {ch}
          </text>
        ))}
      </g>
    </>
  );
}

function Diorama({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#1d3557';
  return (
    <>
      <defs>
        <filter id="st-sh-dio" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="1.8" dy="3" stdDeviation="2.4" floodColor="#000" floodOpacity="0.6" />
        </filter>
        <radialGradient id="st-dio-sky" cx="70%" cy="20%" r="90%">
          <stop offset="0" stopColor="#3b5f8f" />
          <stop offset="1" stopColor={bg} />
        </radialGradient>
      </defs>
      <rect width="160" height="112" fill="url(#st-dio-sky)" />
      <g filter="url(#st-sh-dio)">
        <path d={blob(124, 26, 11, 11, 18, 0.03, 3)} fill="#f4efe2" />
        <path d={wave(58, 7, 8, 11)} fill="#c9d6e6" />
        <path d={tree(28, 40, 0.9, 21)} fill="#2c5b45" />
        <path d={tree(132, 44, 0.8, 24)} fill="#2c5b45" />
        <path d={wave(74, 6, 7, 31)} fill="#e8eef5" />
        <path d={jit([[66, 66], [96, 66], [96, 88], [66, 88]], 0.4, 41)} fill="#e8d7b8" />
        <path d={jit([[61, 67], [81, 50], [101, 67]], 0.4, 42)} fill="#b3202a" />
        <path d={jit([[76, 72], [84, 72], [84, 80], [76, 80]], 0.2, 43)} fill="#e8b23a" />
        <path d={tree(46, 62, 1.1, 51)} fill="#1f6b3a" />
        <path d={wave(92, 5, 6, 61)} fill="#f8fbff" />
      </g>
    </>
  );
}

function Cartoon({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#7fb3d5';
  const [red, green, yellow, white] = [s.palette[0] ?? '#d62828', s.palette[1] ?? '#2a9d3c', s.palette[2] ?? '#f4d35e', s.palette[3] ?? '#ffffff'];
  return (
    <>
      <defs>
        <filter id="st-sh-car" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0.6" dy="1" stdDeviation="0.5" floodColor="#000" floodOpacity="0.45" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <g filter="url(#st-sh-car)">
        <path d={jit([[0, 80], [40, 76], [90, 79], [160, 74], [160, 112], [0, 112]], 0.6, 5)} fill={white} />
        <path d={tree(130, 34, 1.4, 7, 1)} fill={green} />
        <path d={jit([[127, 76], [133, 76], [133, 82], [127, 82]], 0.3, 8)} fill="#8d5524" />
        {/* a flat cut-out kid in a bobble hat */}
        <path d={jit([[52, 64], [80, 64], [84, 92], [48, 92]], 0.8, 9)} fill={red} />
        <path d={blob(66, 50, 19, 17, 16, 0.02, 10)} fill="#f7d6b4" />
        <path d={jit([[46, 44], [86, 44], [82, 30], [66, 24], [50, 30]], 0.8, 11)} fill={green} />
        <path d={blob(66, 22, 5, 5, 10, 0.05, 12)} fill={white} />
        <path d={jit([[46, 46], [86, 46], [86, 41], [46, 41]], 0.5, 13)} fill={white} />
        <path d={blob(59, 52, 4.2, 4.6, 10, 0.03, 14)} fill="#fff" />
        <path d={blob(73, 52, 4.2, 4.6, 10, 0.03, 15)} fill="#fff" />
        <circle cx="60" cy="53" r="1.4" fill="#111" />
        <circle cx="72" cy="53" r="1.4" fill="#111" />
        <path d="M61 61 Q66 64 71 61" fill="none" stroke="#111" strokeWidth="1.2" strokeLinecap="round" />
        <path d={blob(24, 22, 9, 9, 14, 0.04, 16)} fill={yellow} />
      </g>
      {[...Array(14)].map((_, i) => {
        const r = mulberry32(100 + i);
        return <circle key={i} cx={r() * 160} cy={r() * 70} r={1 + r() * 1.3} fill="#fff" opacity="0.9" />;
      })}
    </>
  );
}

function Kinder({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#2f6d3f';
  const p = s.palette;
  return (
    <>
      <defs>
        <filter id="st-sh-kin" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="1" dy="1.8" stdDeviation="1.1" floodColor="#000" floodOpacity="0.5" />
        </filter>
        <filter id="st-glue" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="0.8" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      {/* glue smears (shiny, a bit too much) */}
      <g filter="url(#st-glue)" opacity="0.55">
        <path d={blob(60, 64, 34, 30, 14, 0.35, 3)} fill="#e9f3ea" opacity="0.5" />
        <path d={blob(122, 72, 24, 26, 12, 0.4, 4)} fill="#e9f3ea" opacity="0.45" />
      </g>
      <g filter="url(#st-sh-kin)">
        <g transform="rotate(-7 60 60)">
          <path d={jit([[60, 18], [70, 38], [64, 38], [76, 58], [68, 58], [82, 84], [38, 84], [52, 58], [44, 58], [56, 38], [50, 38]], 2.2, 5)} fill={p[3] ?? '#8ac926'} />
          <path d={jit([[56, 84], [64, 84], [64, 94], [56, 94]], 1.2, 6)} fill="#8d5524" />
        </g>
        <path d={jit([[60, 6], [64, 15], [74, 15], [66, 21], [69, 31], [60, 25], [51, 31], [54, 21], [46, 15], [56, 15]], 1.8, 7)} fill={p[1] ?? '#ffb703'} transform="rotate(14 60 18)" />
        <path d={blob(122, 82, 15, 14, 11, 0.22, 8)} fill="#ffffff" />
        <path d={blob(122, 58, 11, 10, 10, 0.22, 9)} fill="#ffffff" />
        <path d={jit([[122, 57], [134, 60], [122, 61]], 0.6, 10)} fill="#ff8c2a" />
        <path d={blob(38, 100, 6, 5, 8, 0.3, 11)} fill={p[0] ?? '#e63946'} />
        <path d={blob(96, 26, 5, 5, 8, 0.3, 12)} fill={p[4] ?? '#ff70a6'} />
        <path d={blob(140, 20, 6, 5, 8, 0.3, 13)} fill={p[2] ?? '#219ebc'} />
      </g>
      <circle cx="119" cy="55" r="1.1" fill="#111" />
      <circle cx="125" cy="55" r="1.1" fill="#111" />
      {/* glitter */}
      {[...Array(26)].map((_, i) => {
        const r = mulberry32(300 + i);
        return <rect key={i} x={40 + r() * 50} y={10 + r() * 30} width="1.3" height="1.3" fill={r() > 0.5 ? '#ffe680' : '#fff'} opacity={0.7 + r() * 0.3} transform={`rotate(${r() * 90} ${40 + r() * 50} ${10 + r() * 30})`} />;
      })}
    </>
  );
}

function Zine({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#e3ddcf';
  const letters: { ch: string; bg: string; fg: string; font: string; rot: number }[] = [
    { ch: 'N', bg: '#111', fg: '#f5f5f0', font: 'Anton', rot: -6 },
    { ch: 'O', bg: '#ffd400', fg: '#111', font: 'Abril Fatface', rot: 5 },
    { ch: 'E', bg: '#f5f5f0', fg: '#d00000', font: 'Alfa Slab One', rot: -3 },
    { ch: 'L', bg: '#d00000', fg: '#fff', font: 'Bebas Neue', rot: 7 },
  ];
  return (
    <>
      <defs>
        <pattern id="st-zine-dots" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(15)">
          <circle cx="1.6" cy="1.6" r="1.05" fill="#111" />
        </pattern>
        <filter id="st-sh-zine" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0.8" dy="1.2" stdDeviation="0.7" floodColor="#000" floodOpacity="0.45" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      {[...Array(11)].map((_, i) => (
        <rect key={i} x={6 + (i % 2) * 78} y={8 + Math.floor(i / 2) * 18} width={64 + ((i * 7) % 9)} height="1.6" fill="#555" opacity="0.4" />
      ))}
      <g filter="url(#st-sh-zine)">
        <path d={jit([[10, 30], [70, 26], [74, 86], [14, 92]], 1.6, 3)} fill="#f2efe6" />
        <path d={jit([[14, 34], [66, 31], [70, 82], [18, 88]], 1.2, 4)} fill="url(#st-zine-dots)" opacity="0.8" />
        <path d={tree(42, 40, 1.3, 5, 0.8)} fill="#111" />
        {letters.map((l, i) => (
          <g key={i} transform={`rotate(${l.rot} ${92 + i * 16} 58)`}>
            <rect x={84 + i * 16} y={46} width="15" height="22" fill={l.bg} />
            <text x={91.5 + i * 16} y={64} textAnchor="middle" fontFamily={l.font} fontSize="18" fill={l.fg}>
              {l.ch}
            </text>
          </g>
        ))}
      </g>
      <rect x="54" y="20" width="34" height="9" fill="#f5f5f0" opacity="0.45" transform="rotate(-24 71 24)" />
      <rect x="120" y="80" width="30" height="9" fill="#f5f5f0" opacity="0.45" transform="rotate(18 135 84)" />
    </>
  );
}

function Scrapbook({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#b58a5a';
  const deckle: P[] = [];
  const W = 74;
  const H = 62;
  for (let i = 0; i <= 18; i++) deckle.push([i * (W / 18), i % 2 ? 1.6 : 0]);
  for (let i = 0; i <= 14; i++) deckle.push([W - (i % 2 ? 1.6 : 0), i * (H / 14)]);
  for (let i = 18; i >= 0; i--) deckle.push([i * (W / 18), H - (i % 2 ? 1.6 : 0)]);
  for (let i = 14; i >= 0; i--) deckle.push([i % 2 ? 1.6 : 0, i * (H / 14)]);
  return (
    <>
      <defs>
        <filter id="st-sh-scr" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="1.2" dy="2" stdDeviation="1.4" floodColor="#2a1a0a" floodOpacity="0.55" />
        </filter>
        <linearGradient id="st-sepia" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9b28a" />
          <stop offset="1" stopColor="#7d6545" />
        </linearGradient>
      </defs>
      <rect width="160" height="112" fill={bg} />
      {[...Array(40)].map((_, i) => {
        const r = mulberry32(500 + i);
        return <rect key={i} x={r() * 160} y={r() * 112} width={2 + r() * 6} height="0.6" fill="#5b3a29" opacity={0.15 + r() * 0.2} />;
      })}
      <g filter="url(#st-sh-scr)">
        <g transform="translate(30 20) rotate(-6 37 31)">
          <path d={jit(deckle, 0.15, 7)} fill="#f3ead6" />
          <rect x="6" y="6" width="62" height="44" fill="url(#st-sepia)" />
          <path d={jit([[6, 50], [6, 34], [22, 22], [34, 32], [48, 18], [68, 34], [68, 50]], 0.6, 8)} fill="#5e4a32" />
          <path d={tree(22, 26, 0.75, 9, 0.3)} fill="#3e3222" />
          <rect x="6" y="6" width="62" height="44" fill="#fff4d8" opacity="0.18" />
        </g>
        <path d={jit([[100, 62], [142, 58], [144, 96], [104, 100]], 0.8, 10)} fill="#efe6d2" />
      </g>
      <rect x="22" y="14" width="26" height="9" fill="#c94f4f" opacity="0.7" transform="rotate(-38 35 18)" />
      <rect x="92" y="80" width="26" height="9" fill="#c94f4f" opacity="0.7" transform="rotate(-38 105 84)" />
      <text x="122" y="83" textAnchor="middle" fontFamily="Caveat" fontSize="13" fill="#5b3a29" transform="rotate(-4 122 80)">
        June ’86
      </text>
    </>
  );
}

function Victorian({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#ecd9b0';
  const red = s.palette[0] ?? '#7a1c22';
  const gold = s.palette[1] ?? '#c9a227';
  const green = s.palette[2] ?? '#1f4d2e';
  return (
    <>
      <defs>
        <filter id="st-sh-vic" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="1.2" dy="2" stdDeviation="1.3" floodColor="#3a2410" floodOpacity="0.5" />
        </filter>
        <radialGradient id="st-bauble" cx="38%" cy="34%" r="70%">
          <stop offset="0" stopColor="#e05a5a" />
          <stop offset="0.55" stopColor={red} />
          <stop offset="1" stopColor="#3a0a0e" />
        </radialGradient>
        <linearGradient id="st-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3dd8a" />
          <stop offset="0.5" stopColor={gold} />
          <stop offset="1" stopColor="#7a5a10" />
        </linearGradient>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <rect x="6" y="6" width="148" height="100" fill="none" stroke={gold} strokeWidth="1.2" opacity="0.8" />
      <rect x="9" y="9" width="142" height="94" fill="none" stroke={gold} strokeWidth="0.5" opacity="0.6" />
      <g filter="url(#st-sh-vic)">
        {/* white die-cut margin around the scrap */}
        <path d="M80 26 C99 26 112 41 112 60 C112 79 99 94 80 94 C61 94 48 79 48 60 C48 41 61 26 80 26Z M74 18 h12 v9 h-12Z" fill="#fbf8ef" />
        <circle cx="80" cy="60" r="29" fill="url(#st-bauble)" />
        <rect x="75" y="21" width="10" height="8" rx="1" fill="url(#st-gold)" />
        <path d="M58 56 Q80 50 102 56" fill="none" stroke="url(#st-gold)" strokeWidth="2.2" />
        <path d="M54 66 Q80 72 106 66" fill="none" stroke="url(#st-gold)" strokeWidth="1.4" />
        <ellipse cx="70" cy="47" rx="7" ry="4" fill="#fff" opacity="0.55" transform="rotate(-30 70 47)" />
        {/* holly */}
        <path d="M108 90 l8 -6 l2 4 l6 -3 l-1 5 l6 1 l-6 4 l3 4 l-7 -1 l-1 5 l-4 -5 l-5 3 z" fill="#fbf8ef" />
        <path d="M110 89 l7 -5 l2 4 l5 -3 l-1 5 l5 1 l-5 3 l2 4 l-6 -1 l-1 4 l-3 -4 l-5 3 z" fill={green} />
        <circle cx="121" cy="92" r="2.6" fill="#b3202a" stroke="#fbf8ef" strokeWidth="1" />
        <circle cx="126" cy="94" r="2.4" fill="#b3202a" stroke="#fbf8ef" strokeWidth="1" />
      </g>
    </>
  );
}

function Rustic({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#b58a5a';
  const r = mulberry32(77);
  const pts: P[] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + (r() - 0.5) * 0.16 + Math.sin(i * 1.7) * 0.03;
    pts.push([80 + Math.cos(a) * 52 * k, 56 + Math.sin(a) * 38 * k]);
  }
  const outer = jit(pts, 0, 1);
  const inner = jit(
    pts.map(([x, y]) => [80 + (x - 80) * 0.9, 56 + (y - 56) * 0.88] as P),
    0.8,
    2,
  );
  return (
    <>
      <defs>
        <filter id="st-sh-rus" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="1.4" dy="2.4" stdDeviation="1.6" floodColor="#1a0d04" floodOpacity="0.6" />
        </filter>
        <radialGradient id="st-parch" cx="50%" cy="50%" r="60%">
          <stop offset="0.55" stopColor="#efe2c4" />
          <stop offset="0.85" stopColor="#c99a5c" />
          <stop offset="1" stopColor="#6b3d16" />
        </radialGradient>
        <linearGradient id="st-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a5232" />
          <stop offset="1" stopColor="#5e3c22" />
        </linearGradient>
        <radialGradient id="st-candle" cx="15%" cy="10%" r="90%">
          <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.35" />
          <stop offset="1" stopColor="#000" stopOpacity="0.25" />
        </radialGradient>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <rect width="160" height="112" fill="url(#st-wood)" opacity="0.65" />
      {[...Array(9)].map((_, i) => (
        <path key={i} d={`M0 ${8 + i * 12} Q80 ${4 + i * 12 + (i % 3) * 3} 160 ${10 + i * 12}`} stroke="#3e2512" strokeWidth="0.6" fill="none" opacity="0.35" />
      ))}
      <g filter="url(#st-sh-rus)">
        <path d={outer} fill="#2a160a" />
        <path d={inner} fill="url(#st-parch)" />
      </g>
      <path d={tree(80, 28, 1.25, 9, 0.4)} fill="#2f4f3a" />
      <path d={jit([[77, 66], [83, 66], [83, 72], [77, 72]], 0.3, 10)} fill="#5b3a29" />
      <path d="M0 20 Q40 30 80 14 T160 22" stroke="#c9a46a" strokeWidth="1.6" fill="none" strokeDasharray="3 1.5" />
      <text x="80" y="88" textAnchor="middle" fontFamily="Playfair Display" fontWeight="900" fontSize="9" fill="#5b3a29">
        Noel
      </text>
      <rect width="160" height="112" fill="url(#st-candle)" />
    </>
  );
}

/** Closed smooth curve through the points (Catmull-Rom as cubic Béziers): scissors "drawing". */
function smooth(pts: P[]): string {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n];
  let d = `M${at(0)[0].toFixed(1)} ${at(0)[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
}

/** A Matisse-like frond: a stem with alternating rounded lobes. */
function frond(cx: number, base: number, h: number, w: number, lobes: number, seed: number): string {
  const r = mulberry32(seed);
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i <= lobes; i++) {
    const t = i / lobes;
    const y = base - t * h;
    const ww = w * (1 - t * 0.75) * (0.75 + r() * 0.5);
    const bend = Math.sin(t * 2.4 + seed) * 4;
    left.push([cx + bend - ww, y - h / lobes / 2], [cx + bend - ww * 0.25, y - h / lobes]);
    right.push([cx + bend + ww, y - h / lobes / 3], [cx + bend + ww * 0.25, y - h / lobes * 0.85]);
  }
  return smooth([[cx - 2, base], ...left, [cx + Math.sin(2.4 + seed) * 4, base - h - 6], ...right.reverse(), [cx + 2, base]]);
}

function Matisse({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#f5f1e6';
  const [blue, red, yellow, green, orange, , pink] = s.palette;
  return (
    <>
      <defs>
        <filter id="st-sh-mat" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0.6" dy="1.1" stdDeviation="0.8" floodColor="#000" floodOpacity="0.3" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <g filter="url(#st-sh-mat)">
        <path d={jit([[8, 10], [74, 6], [76, 104], [6, 106]], 0.8, 3)} fill={blue ?? '#1f3f99'} />
        <path d={jit([[90, 58], [152, 54], [154, 106], [88, 104]], 0.8, 4)} fill={pink ?? '#f7a6c1'} />
        <path d={frond(40, 102, 80, 16, 5, 5)} fill={green ?? '#2e8b57'} />
        <path d={frond(120, 104, 44, 12, 3, 6)} fill={orange ?? '#f08a4b'} />
        <path d={smooth([[118, 8], [123, 20], [137, 16], [128, 27], [140, 36], [125, 34], [121, 48], [115, 35], [101, 38], [111, 27], [103, 15], [115, 20]])} fill={yellow ?? '#f2c230'} />
        <path d={smooth([[60, 52], [70, 46], [82, 52], [78, 64], [66, 66]])} fill={red ?? '#e0392b'} />
      </g>
    </>
  );
}

function Silhouette({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#f1e9d6';
  const ink = s.palette[0] ?? '#171514';
  return (
    <>
      <defs>
        <filter id="st-sh-sil" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0.5" dy="0.9" stdDeviation="0.6" floodColor="#000" floodOpacity="0.35" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <g filter="url(#st-sh-sil)" fill={ink}>
        {/* a single sheet of black paper: frame, ground, trees, house and deer, with lace cut-outs */}
        <path fillRule="evenodd" d="M4 4H156V108H4Z M8 8V104H152V8Z" />
        <path d={jit([[8, 104], [8, 88], [30, 84], [60, 88], [96, 83], [130, 87], [152, 84], [152, 104]], 0.2, 2)} />
        <path d={tree(24, 46, 1.35, 3, 0.2)} />
        <path d={tree(140, 52, 1.1, 4, 0.2)} />
        <path fillRule="evenodd" d="M52 87V66L64 56L76 66V87Z M58 70h5v6h-5Z M66 70h5v6h-5Z" />
        {/* deer */}
        <path d="M96 84 L97 72 Q96 66 102 65 L118 65 Q122 64 123 58 L122 54 L125 52 L128 55 L127 60 Q126 66 122 70 L121 84 L119 84 L118 73 L104 73 L101 84 L99 84 L99 74 L98 84 Z" />
        <path d="M124 53 L121 45 M122 48 L118 46 M126 52 L131 44 M129 47 L133 46" stroke={ink} strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {/* hanging stars */}
        <path d="M40 8 V22 M100 8 V18 M120 8 V26" stroke={ink} strokeWidth="0.7" />
        <path d={jit([[40, 20], [42, 25], [47, 25], [43, 28], [45, 33], [40, 30], [35, 33], [37, 28], [33, 25], [38, 25]], 0.1, 7)} />
        <path d={jit([[100, 16], [101.5, 20], [105, 20], [102, 22], [103.5, 26], [100, 24], [96.5, 26], [98, 22], [95, 20], [98.5, 20]], 0.1, 8)} />
        <circle cx="120" cy="29" r="3.5" />
      </g>
      {/* little moon cut out of the frame corner */}
      <path d="M138 14a7 7 0 1 0 6 10a5.5 5.5 0 1 1 -6 -10z" fill="#c9a227" opacity="0.9" />
    </>
  );
}

function Tissue({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#f8f5ee';
  const p = s.palette;
  return (
    <>
      <defs>
        <filter id="st-tissue-wrinkle" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09 0.03" numOctaves="2" seed="4" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 1.05" />
        </filter>
      </defs>
      <rect width="160" height="112" fill={bg} />
      <g style={{ mixBlendMode: 'multiply' }} opacity="0.78">
        <path d={blob(118, 28, 20, 18, 12, 0.12, 3)} fill={p[4] ?? '#f6d55c'} />
        <path d={smooth([[0, 80], [40, 70], [90, 78], [160, 66], [160, 112], [0, 112]])} fill={p[2] ?? '#1b98e0'} />
        <path d={smooth([[0, 92], [60, 84], [120, 94], [160, 86], [160, 112], [0, 112]])} fill={p[3] ?? '#2e933c'} />
        <path d={tri(48, 22, 46, 64, 5, 2)} fill={p[3] ?? '#2e933c'} />
        <path d={tri(62, 34, 40, 54, 6, 2)} fill={p[2] ?? '#1b98e0'} />
        <path d={blob(98, 60, 16, 15, 11, 0.15, 7)} fill={p[0] ?? '#d7263d'} />
        <path d={blob(108, 66, 12, 12, 10, 0.15, 8)} fill={p[1] ?? '#f49d37'} />
        <path d={blob(30, 30, 9, 9, 9, 0.2, 9)} fill={p[5] ?? '#6a4c93'} />
      </g>
      {/* wet-glue wrinkles catching the light */}
      <rect width="160" height="112" filter="url(#st-tissue-wrinkle)" opacity="0.35" />
    </>
  );
}

function Generic({ s }: { s: ProjectStyle }) {
  const bg = s.background.color ?? '#e9dcc3';
  return (
    <>
      <rect width="160" height="112" fill={bg} />
      <g>
        {s.palette.slice(0, 5).map((c, i) => (
          <path key={i} d={blob(30 + i * 25, 56 + (i % 2) * 10, 14, 18, 10, 0.12, i + 3)} fill={c} />
        ))}
      </g>
    </>
  );
}

const THUMBS: Record<string, (p: { s: ProjectStyle }) => ReactElement> = {
  cutglue: CutGlue,
  diorama: Diorama,
  cartoon: Cartoon,
  kindergarten: Kinder,
  zine: Zine,
  scrapbook: Scrapbook,
  victorian: Victorian,
  rustic: Rustic,
  matisse: Matisse,
  silhouette: Silhouette,
  tissue: Tissue,
};

export function StyleThumb(props: { style: ProjectStyle; className?: string }) {
  const C = THUMBS[props.style.id] ?? Generic;
  const content = useMemo(() => <C s={props.style} />, [props.style, C]);
  return (
    <svg className={`pk-stylethumb ${props.className ?? ''}`} viewBox="0 0 160 112" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${props.style.name} preview`}>
      {content}
    </svg>
  );
}
