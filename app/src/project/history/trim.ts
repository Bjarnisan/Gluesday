/**
 * How much history a file or an autosave record keeps (pure). Walk outward from the current state,
 * the undo side first, then the redo side with what is left of the shared budget. The first step
 * that does not fit ends that side, so undo never reaches a state with a lost picture.
 */
import type { TrimAccumulator, TrimBudget, TrimReason, TrimStep } from './format';

/**
 * How many steps of one side (nearest first) to keep. A step is kept only if everything it needs
 * fits: the step count, the byte cap, and every picture its state needs is already packed, already
 * carried for the other side, already missing from the card itself, or a history-only picture that
 * this side may carry, that has a blob and that fits the budget. `acc` is updated with what the
 * kept steps add (bytes, picture bytes, extra picture ids).
 */
export function planTrim(steps: readonly TrimStep[], b: TrimBudget, acc: TrimAccumulator): { keep: number; reason: TrimReason | null } {
  for (let i = 0; i < steps.length; i++) {
    if (i >= b.maxSteps) return { keep: i, reason: 'steps' };
    const st = steps[i];
    if (acc.bytes + st.bytes > b.maxBytes) return { keep: i, reason: 'bytes' };
    const fresh: string[] = [];
    let add = 0;
    for (const id of st.needs) {
      if (b.packed.has(id) || acc.extra.has(id) || b.brokenOk.has(id) || fresh.includes(id)) continue;
      const size = b.assetSize(id);
      if (size === null) return { keep: i, reason: 'missing-picture' };
      if (!b.allowExtra) return { keep: i, reason: 'pictures' };
      fresh.push(id);
      add += size;
    }
    if (acc.pictureBytes + add > b.pictureBudget) return { keep: i, reason: 'pictures' };
    acc.bytes += st.bytes;
    acc.pictureBytes += add;
    for (const id of fresh) acc.extra.add(id);
  }
  return { keep: steps.length, reason: null };
}
