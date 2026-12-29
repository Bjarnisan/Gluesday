/**
 * Is the computer on its battery? For what may be done differently then (never AI models, never how a card looks): navigator.getBattery.
 * Where the browser has no such thing (Firefox, Safari), or it fails, the computer counts as plugged in: as the program was before.
 */

/** What the browser tells (BatteryManager): only what is read here. */
export interface BatteryLike {
  charging: boolean;
  addEventListener(type: 'chargingchange', cb: () => void): void;
}
export type GetBattery = () => Promise<BatteryLike>;

export interface Battery {
  /** On the battery now (false until the browser has told, and where it cannot). */
  on(): boolean;
  /** Told whenever that changes; gives back the way to stop being told. */
  changes(cb: (on: boolean) => void): () => void;
}

/** `get`: navigator.getBattery, or a make-believe one (tests). Never throws, and nothing it calls back may stop it. */
export function batteryFrom(get: GetBattery | undefined): Battery {
  let on = false;
  const told = new Set<(on: boolean) => void>();
  const set = (now: boolean): void => {
    if (now === on) return;
    on = now;
    for (const cb of [...told])
      try {
        cb(on);
      } catch (e) {
        console.warn('battery: a listener failed', e);
      }
  };
  try {
    void get?.().then(
      (b) => {
        const read = (): void => set(b.charging === false);
        read();
        b.addEventListener('chargingchange', read);
      },
      () => undefined,
    );
  } catch {
    // (no battery to be had: plugged in)
  }
  return {
    on: () => on,
    changes(cb) {
      told.add(cb);
      return () => void told.delete(cb);
    },
  };
}

let shared: Battery | null = null;
/** The computer's battery, asked once. */
export function battery(): Battery {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { getBattery?: GetBattery });
  return (shared ??= batteryFrom(typeof nav?.getBattery === 'function' ? () => nav.getBattery!() : undefined));
}
