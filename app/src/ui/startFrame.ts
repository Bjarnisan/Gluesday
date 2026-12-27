/**
 * Keeps the program's frame (menu bar, tools, panel, status bar) as it looks right after a start, so that the next start can show it at
 * once: public/frame.js puts it on screen before this program's script has even been read, and React replaces it with the real one.
 *
 * It is the frame of an EMPTY start only, never a card: taken before anything was touched, without the card view's contents, and kept in
 * this browser alone. It is shown only when the build, the window's size and every remembered choice are the same as when it was taken.
 */
import { useQuickEntry } from '../quick/entry';
import { useStore } from '../state/store';
import { aiSummary } from './menus/menuStore';

export const FRAME_KEY = 'gluesday.frame';
/** What changes from start to start without changing the frame. The same list as in public/frame.js. */
const SKIP = /^gluesday\.(sessions(\.|$)|log\.|frame$|aliveNext$|catLast$|lastCard$|backendCrashAck$)/;
/** Much larger than any frame so far (0.12 million characters), and well within what a browser gives a page (5 million). */
const MOST_CHARS = 900_000;
/** The letters' files, as text: about 25,000 characters each. */
const MOST_FONT_CHARS = 400_000;
/** Looked at this often after the start, this many times: taken once the panels have their paper and their letters. */
const EVERY_MS = 500;
const TIMES = 40;

/** Every remembered choice, as a sum: enough to tell whether one changed, and it says nothing about what they are. */
export function choices(store: Storage): string {
  const now = Object.keys(store).filter((k) => !SKIP.test(k)).sort().map((k) => `${k}=${store.getItem(k)}`).join('\n');
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < now.length; i++) {
    a = Math.imul(a ^ now.charCodeAt(i), 0x01000193);
    b = (Math.imul(b ^ now.charCodeAt(i), 0x5bd1e995) + (b >>> 13)) | 0;
  }
  return `${now.length}.${a >>> 0}.${b >>> 0}`;
}

/** Leaves out of the copy what is not displayed (closed panels: four parts in five). */
function dropUnseen(live: Element, copy: Element): void {
  const theirs = [...copy.children];
  [...live.children].forEach((el, i) => {
    if (getComputedStyle(el).display === 'none') theirs[i]?.remove();
    else if (theirs[i]) dropUnseen(el, theirs[i]);
  });
}

/** The frame as text, or null when it is not the plain one of an empty start. */
export function frameOf(app: Element | null): string | null {
  if (!app || app.hasAttribute('data-shell')) return null;
  const copy = app.cloneNode(true) as Element;
  dropUnseen(app, copy);
  // the plain parts and nothing else: a note, a dialog or a message may name somebody's card
  if ([...copy.children].some((e) => !e.matches('.menubar, .app-main, .statusbar')) || copy.querySelector('.pk-status-text')?.textContent !== 'Ready') return null;
  // the card view is drawn, not written: its place stays, its contents do not
  copy.querySelector('.viewport')?.replaceChildren();
  // (a picture made by the page has an address that is gone at the next start)
  if (copy.querySelector('[src^="blob:"], [href^="blob:"]')) return null;
  // what the AI helper answered last time says nothing about today: every start begins with asking it
  const ai = copy.querySelector('.pk-ai');
  if (ai) {
    const asking = aiSummary(undefined);
    ai.className = `pk-status-chip pk-ai pk-ai-${asking.level}`;
    ai.removeAttribute('title');
    ai.replaceChildren(...[ai.querySelector('.pk-ai-dot')].filter((x) => x !== null), asking.text);
  }
  return copy.outerHTML;
}

export interface KeptFont {
  family: string;
  weight: string;
  style: string;
  /** The file, base64. */
  data: string;
}

/** The letters the frame is written in (those that can be seen): without them it would come in other ones first, and jump. */
async function fontsOf(app: Element): Promise<KeptFont[]> {
  const used = new Set<string>();
  for (const el of [app, ...app.querySelectorAll('*')]) {
    if (![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) || !el.getClientRects().length) continue;
    const s = getComputedStyle(el);
    used.add(`${bare(s.fontFamily.split(',')[0])}|${s.fontWeight}|${s.fontStyle}`);
  }
  const rules = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r): r is CSSFontFaceRule => r instanceof CSSFontFaceRule);
  const out: KeptFont[] = [];
  let chars = 0;
  for (const r of rules) {
    const family = bare(r.style.getPropertyValue('font-family')), weight = r.style.getPropertyValue('font-weight') || '400', style = r.style.getPropertyValue('font-style') || 'normal';
    const range = r.style.getPropertyValue('unicode-range');
    if (!used.has(`${family}|${weight}|${style}`) || (range && !/U\+0{0,3}-0{0,2}FF\b|U\+0+-FF\b/i.test(range))) continue; // (the plain Latin letters only)
    const file = /url\("?([^")]+\.woff2)"?\)/.exec(r.style.getPropertyValue('src'))?.[1];
    if (!file) continue;
    const bytes = new Uint8Array(await (await fetch(new URL(file, r.parentStyleSheet?.href ?? location.href))).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const data = btoa(text);
    if ((chars += data.length) > MOST_FONT_CHARS) break;
    out.push({ family, weight, style, data });
  }
  return out;
}
const bare = (s: string): string => s.trim().replace(/^["']|["']$/g, '');

/** `first`: the empty card this page began with. Any other one (opened, or changed) is somebody's own, and its name is on the frame. */
async function keep(first: unknown): Promise<void> {
  try {
    const main = document.querySelector('script[type="module"][src]')?.getAttribute('src');
    const s = useStore.getState();
    if (!main || location.search || location.hash || useQuickEntry.getState().view !== 'full' || s.ui.dialog || s.ui.busy || s.ui.rightTab !== 'layers' || s.ui.tool !== 'select' || s.project !== first || s.project.layers.length || s.dirty) return;
    const html = frameOf(document.querySelector('#root > .app'));
    if (!html || html.length > MOST_CHARS) return;
    const root = document.documentElement;
    const style = [...root.style].filter((n) => !root.style.getPropertyValue(n).includes('blob:')).map((n) => `${n}:${root.style.getPropertyValue(n)}`).join(';');
    const what = { build: main, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, choices: choices(localStorage), theme: root.dataset.theme ?? '', style, html };
    // (read last: whatever is done meanwhile no longer matters, the frame has been taken)
    const next = JSON.stringify({ ...what, fonts: await fontsOf(document.querySelector('#root > .app')!) });
    if (localStorage.getItem(FRAME_KEY) !== next) localStorage.setItem(FRAME_KEY, next);
  } catch {
    try {
      localStorage.removeItem(FRAME_KEY); // full: what the cards need comes first
    } catch {
      /* no storage: the next start is as it always was */
    }
  }
}

/** Takes the frame once, some seconds after the start, unless somebody has begun to work by then. */
export function keepFrameLater(): void {
  if (typeof window === 'undefined') return;
  const HANDS = ['pointerdown', 'keydown', 'wheel', 'drop', 'pointermove'] as const;
  let touched = false;
  const first = useStore.getState().project;
  const hand = (e: Event) => {
    // (a pointer that passes over a button colours it: taken a little later, when it rests outside, would be a guess)
    if (e.type !== 'pointermove' || (e.target as Element | null)?.closest?.('button, [role="tab"], input, summary')) touched = true;
    if (touched) for (const h of HANDS) removeEventListener(h, hand, true);
  };
  for (const h of HANDS) addEventListener(h, hand, { capture: true, passive: true });
  let left = TIMES;
  const look = () => {
    if (touched) return;
    if (document.documentElement.dataset.textures !== 'ready' || document.fonts?.status === 'loading') {
      if (--left > 0) setTimeout(look, EVERY_MS);
      return;
    }
    const go = () => {
      for (const h of HANDS) removeEventListener(h, hand, true);
      if (!touched) void keep(first);
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 5000 });
    else go();
  };
  setTimeout(look, EVERY_MS);
}
