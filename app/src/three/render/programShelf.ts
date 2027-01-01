/**
 * Programs that no sheet needs just now. three deletes a program with the last material that is drawn with it, and has it compiled again when it is asked
 * for once more, the page waiting for it where it is first drawn with (seconds for some, where the driver goes through Direct3D): at each "burn, undo, burn",
 * and for all that was made ready for a card before it was shown. So of each program one material stays when its sheet goes, emptied of all else.
 */
import * as THREE from 'three';

/** So many are kept: a full card has about 90 in use, and some 50 others when it burns. */
const MOST = 96;
const NOTHING = (): void => {};
type Props = Record<string, unknown> & { programs?: Map<string, unknown> };

export class ProgramShelf {
  /** By the program's own key, the longest unused first. */
  private readonly held = new Map<string, THREE.Material>();
  constructor(private readonly props: { get(m: THREE.Material): unknown }) {}

  get size(): number {
    return this.held.size;
  }

  /** `m` is about to be disposed of. Where it has a program that is not kept yet it stays for that, and its dispose() does nothing. */
  keep(m: THREE.Material): void {
    const props = this.props.get(m) as Props, keys = [...(props.programs?.keys() ?? [])];
    let wanted = false;
    for (const k of keys) {
      const had = this.held.get(k);
      if (had === m) return;
      if (!had) wanted = true;
      // (asked for again: the last to go)
      else this.held.delete(k), this.held.set(k, had);
    }
    if (!wanted) return;
    for (const k of Object.keys(props)) if (k !== 'programs') delete props[k];
    m.dispose = () => {};
    // (each of these closes over the pictures of its sheet; the program goes by the key that three has noted, this is not asked again)
    Object.assign(m, { onBeforeCompile: NOTHING, onBeforeRender: NOTHING, customProgramCacheKey: () => '' });
    m.userData = {};
    if (m instanceof THREE.ShaderMaterial) m.uniforms = {};
    for (const k of keys) if (!this.held.has(k)) this.held.set(k, m);
    while (this.held.size > MOST) this.letGo(this.held.values().next().value!);
  }

  private letGo(m: THREE.Material): void {
    for (const [k, q] of [...this.held]) if (q === m) this.held.delete(k);
    THREE.Material.prototype.dispose.call(m);
  }

  clear(): void {
    for (const m of new Set(this.held.values())) this.letGo(m);
  }
}
