/**
 * Reading the interface level: ONE hook, `useInterfaceLevel()`, that first looks for a `LevelOverride` above it and only
 * then reads the store.
 *
 * Why an override: zustand v5 renders the store's INITIAL state on the server, so `renderToStaticMarkup` ignores
 * `setState`. Tests (and the coverage runner) wrap what they render in `<LevelOverride level="all" peeked={[...]}>`
 * instead. Product code never mounts one.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLevel } from './levelStore';
import type { InterfaceLevel } from './levels';

export interface LevelOverrideValue {
  level: InterfaceLevel;
  /** Scope ids whose chip is open. */
  peeked: ReadonlySet<string>;
}

const OverrideContext = createContext<LevelOverrideValue | null>(null);

/** Forces the level (and the open chips) for everything below. For tests and the coverage runner. */
export function LevelOverride(props: { level: InterfaceLevel; peeked?: Iterable<string>; children?: ReactNode }) {
  const list = props.peeked ? [...props.peeked].join('\u0000') : '';
  const value = useMemo<LevelOverrideValue>(() => ({ level: props.level, peeked: new Set(list ? list.split('\u0000') : []) }), [props.level, list]);
  return <OverrideContext.Provider value={value}>{props.children}</OverrideContext.Provider>;
}

/** Whether a LevelOverride is above (the store is then not what is shown). */
export function useLevelOverridden(): boolean {
  return useContext(OverrideContext) !== null;
}

/** The level and the open chips: the override when there is one, otherwise the store. */
export function useInterfaceLevel(): LevelOverrideValue {
  const o = useContext(OverrideContext);
  const level = useLevel((s) => s.level);
  const peeked = useLevel((s) => s.peeked);
  return o ?? { level, peeked };
}
