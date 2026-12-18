/**
 * Test crash probes for the DEV hooks (`__gluesdayDiag.crash('render' | 'region')`, devCrash.ts):
 * a component that throws during its next render once armed.
 *
 * DEV builds only. Nothing imports this module but devCrash.ts, and devCrash.ts is only ever
 * loaded with a dynamic import behind `import.meta.env.DEV` (diag/install.ts, ui/App.tsx), so a
 * production build contains no probe code at all (diag/__tests__/devOnly.test.ts guards that).
 * App.tsx mounts the probe through devCrash's default export (React.lazy):
 *
 *   'render'  <CrashProbe kind="render" /> inside <App/>, under the top-level boundary only
 *   'region'  <CrashProbe kind="region" /> inside the RightPanel region boundary
 */
import { useEffect, useSyncExternalStore } from 'react';

export type ProbeKind = 'render' | 'region';

const armed = new Set<ProbeKind>();
const mounted: Record<ProbeKind, number> = { render: 0, region: 0 };
const listeners = new Set<() => void>();

function emit(): void {
  for (const f of listeners) f();
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Arms a probe: it throws on its next render. Returns false when no such probe is mounted. */
export function armCrashProbe(kind: ProbeKind): boolean {
  if (!import.meta.env.DEV && import.meta.env.MODE !== 'test') return false; // belt and braces: production never loads this module
  armed.add(kind);
  emit();
  return mounted[kind] > 0;
}

export function useCrashProbe(kind: ProbeKind): void {
  const isArmed = useSyncExternalStore(
    subscribe,
    () => armed.has(kind),
    () => false,
  );
  useEffect(() => {
    mounted[kind]++;
    return () => {
      mounted[kind]--;
    };
  }, [kind]);
  if (isArmed) {
    // disarm after this task: React retries a failed render once in the same task, which must fail too
    setTimeout(() => {
      if (armed.delete(kind)) emit();
    }, 0);
    throw new Error(`Test crash (${kind}): thrown on purpose by __gluesdayDiag.crash('${kind}')`);
  }
}

/** Renders nothing; throws once armed (see armCrashProbe). */
export function CrashProbe(props: { kind: ProbeKind }): null {
  useCrashProbe(props.kind);
  return null;
}
