/**
 * The page a receiver opens: the card on a table, with parts that a mouse, a finger or the keyboard moves. The same player as in the
 * program (../player.ts). Built into one self-contained file (mechPlugin.ts, page.ts): it loads nothing from anywhere.
 */
import type { Vec2 } from '../../model/types';
import { COME_MS, Holding, received } from '../../hands/received';
import { mul, scaling, shift, type Mat } from '../frames';
import { holdPart } from '../hold';
import { Player, type MechConfig } from '../player';
import type { PageData } from './page';

const WORDS: Record<MechConfig['kind'], [string, string, string]> = {
  flap: ['Open the door', 'Pull the yellow button to open the door.', 'Press Enter, or the arrow keys, to open and shut it.'],
  pullup: ['Pull the strip up', 'Pull the yellow button up.', 'Press Enter, or the arrow keys, to pull it up and push it down.'],
  jack: ['Pull the string', 'Pull the yellow button down and let go.', 'Press Enter, or the arrow down key, to pull the string.'],
  wheel: ['Turn the wheel', 'Turn the wheel by the yellow button.', 'Press Enter, or the arrow keys, to turn it.'],
};
/** Which way the button stands off from the part, px. */
const AWAY: Record<MechConfig['kind'], Vec2> = { flap: [20, 0], pullup: [0, -20], jack: [0, 24], wheel: [0, 20] };
const AGAIN = 'It stuck. Pull once more.';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const load = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('a picture did not load'));
    img.src = src;
  });

async function start(): Promise<void> {
  const { config, pics, hands } = JSON.parse(el('data').textContent!) as PageData;
  const player = new Player(config, await Promise.all(pics.map(load)));
  // the maker's own hands, when they are in the file; not for somebody who asked for less motion
  const paintHand = hands && !matchMedia('(prefers-reduced-motion: reduce)').matches ? await received(hands).catch(() => null) : null;
  const holding = paintHand && new Holding(hands!.left, paintHand);
  const stage = el('stage');
  const canvas = el<HTMLCanvasElement>('c');
  const hint = el('hint');
  const ctx = canvas.getContext('2d')!;
  let zoom = 1; // css px per mm
  let off: Vec2 = [0, 0];

  // --- the yellow buttons --------------------------------------------------------------------------------------------------------
  const buttons = config.mechs.map((m, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'h';
    b.setAttribute('aria-label', `${WORDS[m.kind][0]}. ${WORDS[m.kind][2]}`);
    b.innerHTML = '<i></i><svg width="20" height="12" viewBox="0 0 20 12" aria-hidden="true"><path d="M1 6 6.5 1v3.3h7V1L19 6l-5.5 5V7.7h-7V11z" fill="#2b2119"/></svg>';
    b.addEventListener('keydown', (e) => {
      const more = m.kind === 'jack' ? ['ArrowDown', 'ArrowRight'] : ['ArrowUp', 'ArrowRight'];
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      const q = player.motions[i];
      const by = more.includes(e.key) ? 1 : -1;
      q.send(q.turns ? q.pos + by / 24 : Math.max(0, Math.min(1, Math.round((q.pos + by * 0.1) * 10) / 10)));
      used();
      run();
    });
    b.addEventListener('focus', () => b.matches(':focus-visible') && (hint.textContent = WORDS[m.kind][2]));
    // (a mouse and a finger are read below; this is Enter, the space bar and a screen reader)
    b.addEventListener('click', (e) => {
      if (e.detail === 0) tap(i);
    });
    stage.append(b);
    return b;
  });
  stage.classList.add('new');
  hint.textContent = config.mechs.length > 1 ? 'Something on this card moves. Try the yellow buttons.' : WORDS[config.mechs[0].kind][1];
  let fresh = true;
  const used = () => {
    if (!fresh) return;
    fresh = false;
    stage.classList.remove('new');
    hint.textContent = '';
  };
  /** The part a hand has hold of, and until when it is still on its way to it. */
  let pulled = { i: -1, wait: 0, opening: true };
  const withHand = (i: number): number => {
    if (!holding) return 0;
    if (i !== pulled.i) holding.drop();
    pulled = { i, wait: performance.now() + COME_MS + 60, opening: player.motions[i].pos < 0.5 };
    return COME_MS;
  };
  /** By itself: at once, or when the hand is there. */
  const tap = (i: number) => {
    const go = () => {
      if (player.motions[i].held) return;
      player.tap(i);
      run();
    };
    const ms = withHand(i);
    used();
    if (!ms) return go();
    setTimeout(go, ms);
    run();
  };

  // --- drawing -------------------------------------------------------------------------------------------------------------------
  const paint = () => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const [w, h] = [Math.round(W * d), Math.round(H * d)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    zoom = Math.min((W - 24) / config.w, (H - 64) / config.h);
    off = [(W - config.w * zoom) / 2, (H - 32 - config.h * zoom) / 2];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const view: Mat = mul(scaling(d), mul(shift(...off), scaling(zoom)));
    ctx.setTransform(...view);
    ctx.fillStyle = '#20140c';
    for (const [grow, a] of [[1.6, 0.1], [1, 0.12], [0.4, 0.16]]) {
      ctx.globalAlpha = a;
      ctx.fillRect(-grow + 0.5, -grow + 1.2, config.w + 2 * grow, config.h + 2 * grow);
    }
    ctx.globalAlpha = 1;
    player.draw(ctx, view);
    if (holding && pulled.i >= 0) {
      const now = performance.now(), q = player.motions[pulled.i];
      const grab = q.held || q.shown || now < pulled.wait ? holdPart(player, pulled.i, view, hands!.left, pulled.opening, q.held) : {};
      holding.want('lead', grab.lead ?? null, now, d);
      holding.want('other', grab.other ?? null, now, d);
      holding.draw(ctx, { w, h, dpr: d, mm: zoom * d, card: { x: off[0] * d, y: off[1] * d, w: config.w * zoom * d, h: config.h * zoom * d } }, now);
    }
    config.mechs.forEach((m, i) => {
      const at = player.handle(i);
      // away from the part, whichever way it is turned
      const [a, b, c, e] = m.frame;
      const dir: Vec2 = m.kind === 'flap' ? [a, b] : [c, e];
      const l = Math.hypot(...dir) || 1;
      const open = m.kind === 'flap' && player.motions[i].pos > 0.5 ? -1 : 1;
      const far = (AWAY[m.kind][0] || AWAY[m.kind][1]) * open;
      const keep = (v: number, max: number) => Math.max(24, Math.min(max - 24, v));
      const x = keep(off[0] + at[0] * zoom + (dir[0] / l) * far, W);
      const y = keep(off[1] + at[1] * zoom + (dir[1] / l) * far, H);
      buttons[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      (buttons[i].lastElementChild as SVGElement).style.transform = `rotate(${Math.atan2(dir[1], dir[0]).toFixed(3)}rad)`;
    });
  };
  let raf = 0;
  let last = 0;
  const run = () => {
    if (raf) return;
    last = performance.now();
    const loop = (now: number) => {
      const moves = player.step(Math.min(0.05, Math.max(0.001, (now - last) / 1000)));
      last = now;
      paint();
      const busy = moves || (!!holding && !holding.over(performance.now()));
      const stuck = player.motions.some((q) => q.jammed);
      if (stuck && hint.textContent === '') hint.textContent = AGAIN;
      else if (!stuck && hint.textContent === AGAIN) hint.textContent = '';
      raf = busy ? requestAnimationFrame(loop) : 0;
    };
    raf = requestAnimationFrame(loop);
  };

  // --- mouse and finger ----------------------------------------------------------------------------------------------------------
  const mm = (e: PointerEvent): Vec2 => {
    const r = stage.getBoundingClientRect();
    return [(e.clientX - r.left - off[0]) / zoom, (e.clientY - r.top - off[1]) / zoom];
  };
  let hand: { id: number; i: number; x: number; y: number; from: Vec2; moved: boolean } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    if (hand || e.button !== 0) return;
    const b = (e.target as Element).closest('button');
    const from = mm(e);
    const i = b ? buttons.indexOf(b as HTMLButtonElement) : player.hit(from, 12 / zoom);
    if (i < 0) return;
    hand = { id: e.pointerId, i, x: e.clientX, y: e.clientY, from, moved: false };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!hand) {
      if (e.pointerType === 'mouse') stage.style.cursor = player.hit(mm(e), 2) >= 0 ? 'grab' : '';
      return;
    }
    if (e.pointerId !== hand.id) return;
    if (!hand.moved && Math.hypot(e.clientX - hand.x, e.clientY - hand.y) > 4) {
      hand.moved = true;
      stage.classList.add('held');
      used();
      player.grab(hand.i, hand.from);
      withHand(hand.i);
    }
    if (hand.moved) {
      player.move(mm(e));
      run();
    }
  });
  const up = (e: PointerEvent) => {
    if (!hand || e.pointerId !== hand.id) return;
    const { i, moved } = hand;
    hand = null;
    stage.classList.remove('held');
    if (moved) {
      player.release();
      run();
    } else if (e.type === 'pointerup') tap(i);
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  addEventListener('resize', paint);
  paint();
}

start().catch(() => {
  // (the plain picture is better than an empty table)
  document.documentElement.className = '';
});
