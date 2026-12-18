/**
 * Test crash probes for the DEV hooks (`__gluesdayDiag.crash('render' | 'region')`, devCrash.ts):
 * a component that throws during its next render once armed. Only devCrash (DEV builds) ever arms
 * one, so in production the probes render nothing and never throw.
 *
 *   'render'  useProjectLifecycle() hosts it (inside <App/>, under the top-level boundary)
 *   'region'  <CrashProbe kind="region" /> placed inside the RightPanel region boundary (App.tsx)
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
  if (!import.meta.env.DEV && import.meta.env.MODE !== 'test') return false; // never in a production build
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
