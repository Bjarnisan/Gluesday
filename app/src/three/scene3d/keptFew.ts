/**
 * Keeps the last few of something slow that is worked out from a thing that never changes (a burn map, an outline) and a name for all else it depends on.
 * The same question gives the very same answer, so nothing built from it changes. Only a few: a burn map lives as long as the undo history, and what is
 * made from one is megabytes.
 */
export class KeptFew<T> {
  private list: { of: object; name: string; made: T }[] = [];
  constructor(private readonly most: number) {}

  get(of: object, name: string, make: () => T): T {
    const i = this.list.findIndex((q) => q.of === of && q.name === name);
    // (asked again: the last to go)
    const e = i < 0 ? { of, name, made: make() } : this.list.splice(i, 1)[0];
    this.list.push(e);
    if (this.list.length > this.most) this.list.shift();
    return e.made;
  }
}
