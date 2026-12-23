/**
 * Is anything of a picture still on its way? What is not ready when a picture is drawn (a program still compiling, a shape still being
 * worked out) is drawn in a simpler way for now, and the draw says so: Renderer.lack(name, until). The view just draws again later. A saved
 * file and the gates that compare pictures must never hold such a stand-in: both ask here, and both draw again until nothing is missing.
 *
 * Something new that is drawn before it is finished: call lack() (PassContext.lack in a pass) and it is waited for everywhere.
 */

/** What the draws had to do without: its name, and when to draw again (null = it will never come, it did not compile). */
export type Lacks = Map<string, Promise<unknown> | null>;

export interface CanLack {
  /** Set by a draw that did without something that is still coming. */
  missedFullPiece?: boolean;
  lacks?: Lacks;
}

/** What the picture drawn last does not have, by name. Empty = it is finished. */
export function lacksOf(r: CanLack): string[] {
  return [...(r.lacks ?? [])].filter(([, until]) => until === null || r.missedFullPiece).map(([name, until]) => (until === null ? `${name} (did not compile)` : name));
}

/** From here on, only what is drawn next counts. */
export function drawAfresh(r: CanLack): void {
  r.missedFullPiece = false;
  r.lacks?.clear();
}

/**
 * Draws, waits (without blocking) for what the picture lacks and draws again, at most `again` times and for `limitMs`. `renderer` is asked
 * each time: it may be another one after a graphics restart, and nothing is waited for on behalf of one that is gone. `lacks` is what the
 * picture still does not have then.
 */
export async function drawWhole<T>(renderer: () => CanLack | null | undefined, draw: (time: number) => T | Promise<T>, o: { again?: number; limitMs?: number } = {}): Promise<{ drawn: T; lacks: string[] }> {
  const t0 = performance.now(), again = o.again ?? 3, limit = o.limitMs ?? Infinity;
  for (let time = 0; ; time++) {
    const r = renderer();
    if (r) drawAfresh(r);
    const drawn = await draw(time);
    if (!r?.missedFullPiece || time >= again) return { drawn, lacks: r ? lacksOf(r) : [] };
    const lacks = lacksOf(r);
    let come = false;
    void Promise.allSettled([...(r.lacks?.values() ?? [])]).then(() => (come = true));
    while (!come && renderer() === r) {
      if (performance.now() - t0 > limit) return { drawn, lacks };
      await new Promise((res) => setTimeout(res, 50));
    }
  }
}
