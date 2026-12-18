/**
 * The viewport frame cache's least-recently-used rule (pure, so it is unit-tested without GL).
 * `item` is marked most recently used BEFORE anything is evicted: the frame just created or requested is never
 * the one disposed (it was: a new frame has used 0, so it sorted last and was freed while it was being drawn into).
 */
export function touchLru<T extends { used: number }>(list: T[], item: T, stamp: number, max: number): T[] {
  item.used = stamp;
  if (!list.includes(item)) list.push(item);
  if (list.length <= max) return [];
  list.sort((a, b) => b.used - a.used);
  return list.splice(max);
}
