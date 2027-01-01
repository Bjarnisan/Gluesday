/**
 * Keeps the last few of something slow that is worked out from a thing that never changes (a burn map, an outline) and a name for all else it depends on.
 * The same question gives the very same answer, so nothing built from it changes. Only a few: a burn map lives as long as the undo history, and what is
 * made from one is megabytes.
 */
export class KeptFew<T> {
  private list: Kept<T>[] = [];
  constructor(private readonly most: number) {}

  get(of: object, name: string, make: () => T): T {
    return (this.has(of, name) ?? this.add(of, name, make())).made;
  }
  /** The same for what is made in steps (util/steps.ts). */
  *steps(of: object, name: string, make: () => Generator<void, T>): Generator<void, T> {
    return (this.has(of, name) ?? this.add(of, name, yield* make())).made;
  }

  private has(of: object, name: string): Kept<T> | undefined {
    const i = this.list.findIndex((q) => q.of === of && q.name === name);
    // (asked again: the last to go)
    if (i >= 0) this.list.push(...this.list.splice(i, 1));
    return i < 0 ? undefined : this.list[this.list.length - 1];
  }
  private add(of: object, name: string, made: T): Kept<T> {
    const e = { of, name, made };
    this.list.push(e);
    if (this.list.length > this.most) this.list.shift();
    return e;
  }
}

interface Kept<T> {
  of: object;
  name: string;
  made: T;
}
