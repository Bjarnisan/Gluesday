/** Which tool the person is working with, and where the hand that holds it is. No canvas and no React: ToolHand.tsx draws it. */
import { GLITTER_INKS } from '../glitter/model';
import type { Pt } from '../motion/handMotion';
import type { AppState } from '../state/store';
import type { ToolPrefs } from '../ui/panels/toolPrefs';
import type { useDraw } from '../ui/viewport/drawStore';
import { COME_MS, GO_MS, SeeThrough } from './hold';
import { awayAt } from './path';
import { penOf, type ToolId } from './tools';

export interface InHand { tool: ToolId; colour: string }

/** What a press on the card does now, if it is work for a tool in a hand. (No scissors: the line under the pointer has to be seen.) */
export function inHand(ui: Pick<AppState['ui'], 'tool'>, prefs: Pick<ToolPrefs, 'glitterStep' | 'glitterInk' | 'glitterBusy'>, draw: Pick<ReturnType<typeof useDraw.getState>, 'on' | 'tool' | 'color'>): InHand | null {
  if (ui.tool === 'text') return draw.on ? { tool: penOf(draw.tool), colour: draw.color } : null;
  const glue: InHand = { tool: 'glue', colour: '' };
  if (ui.tool === 'glue') return glue;
  if (ui.tool !== 'glitter' || prefs.glitterBusy) return null;
  if (prefs.glitterStep === 'glue') return glue;
  return prefs.glitterStep === 'pour' ? { tool: 'shaker', colour: (GLITTER_INKS.find((i) => i.id === prefs.glitterInk) ?? GLITTER_INKS[0]).hex } : null;
}

/** So long the hand waits over the card for the next stroke: somebody who writes does not take the hand away after every line. */
export const WAIT_MS = 650;

/** One hand with one tool, from the first press until it has gone. */
export class PointerHand {
  private letGo: number | null = null;
  private upAt = -Infinity;
  private readonly seen: SeeThrough;

  constructor(readonly what: InHand, private at: Pt, private since: number, private readonly dpr: number) {
    this.seen = new SeeThrough(dpr);
  }

  move(at: Pt): void {
    this.at = at;
  }
  press(at: Pt, now: number): void {
    // (one that was on its way out comes back from where it is)
    const away = this.away(now);
    if (away > 0) this.since = now - COME_MS * (1 - away);
    this.at = at;
    this.letGo = null;
  }
  release(now: number): void {
    this.letGo ??= now;
    this.upAt = now;
  }
  /** The pointer is over a button or has left the card: it does not wait. */
  leave(now: number): void {
    if (this.letGo !== null) this.letGo = Math.min(this.letGo, now - WAIT_MS);
  }
  private away(now: number): number {
    return Math.max(awayAt(now - this.since, COME_MS, Infinity, 1), this.letGo === null ? 0 : awayAt(now - this.letGo, 0, WAIT_MS, GO_MS));
  }
  over(now: number): boolean {
    return this.letGo !== null && now - this.letGo >= WAIT_MS + GO_MS;
  }

  pose(now: number): { tip: Pt; lift: number; away: number; alpha: number } {
    const { dpr } = this, down = this.letGo === null;
    const up = down ? 0 : Math.min(1, (now - this.upAt) / 90);
    // glitter is shaken out from above the card; glue and pens touch it
    const shake = this.what.tool === 'shaker' ? 16 + (down ? 5 * Math.sin(now / 38) : 0) : 0;
    return { tip: this.at, lift: (shake + 9 * up) * dpr, away: this.away(now), alpha: this.seen.at(this.at, now) };
  }
}
