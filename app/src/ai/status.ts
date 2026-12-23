/**
 * Shared, polled AI-helper status (health). UI subscribes via ui/ai/useAiStatus.
 * OWNER: AI frontend agent.
 */
import { getHealth, AI_OFFLINE_MESSAGE, errorMessage, type Health } from './client';

export interface AiStatus {
  state: 'unknown' | 'checking' | 'online' | 'offline';
  health: Health | null;
  /** performance.now() of the last finished check. */
  checkedAt: number;
  message: string;
}

let status: AiStatus = { state: 'unknown', health: null, checkedAt: 0, message: '' };
const listeners = new Set<() => void>();
let inflight: Promise<AiStatus> | null = null;
let timer: ReturnType<typeof setTimeout> | 0 = 0;
let watchers = 0;

export function getAiStatus(): AiStatus {
  return status;
}

export function subscribeAiStatus(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function set(s: AiStatus) {
  status = s;
  listeners.forEach((f) => f());
}

/** Checks the backend now (coalesces concurrent calls). */
export function refreshAiStatus(): Promise<AiStatus> {
  if (inflight) return inflight;
  if (status.state === 'unknown') set({ ...status, state: 'checking' });
  inflight = getHealth()
    .then(
      (h) => ({ state: 'online' as const, health: h, checkedAt: performance.now(), message: describe(h) }),
      (e) => ({ state: 'offline' as const, health: null, checkedAt: performance.now(), message: errorMessage(e) || AI_OFFLINE_MESSAGE }),
    )
    .then((s) => {
      inflight = null;
      set(s);
      schedule();
      return s;
    });
  return inflight;
}

/** True while the helper is still loading its interactive models after a start. */
export function isWarming(h: Health | null | undefined): boolean {
  if (!h) return false;
  if (h.warmup && h.warmup.done === false) return true;
  return !!(h.models?.segment?.warming || h.models?.matting?.warming);
}

function describe(h: Health): string {
  if (h.ai === false) return 'The AI part is not installed on this computer. Everything else works.';
  if (isWarming(h)) return `AI helper warming up${h.gpu ? ` on ${h.gpu}` : ''}…`;
  const dev = h.gpu ? h.gpu : h.device;
  return `AI helper running${dev ? ` on ${dev}` : ''}`;
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = 0;
  if (watchers <= 0) return;
  // Poll more often while the helper is down (so it lights up soon after start.bat) and while it is
  // still warming its models up (so "warming up" disappears as soon as it is ready).
  const ms = status.state === 'online' ? (isWarming(status.health) ? 2_000 : 30_000) : 5_000;
  timer = setTimeout(() => {
    timer = 0;
    void refreshAiStatus();
  }, ms);
}

/** Start polling while at least one watcher is active. Returns the stop function. */
export function watchAiStatus(): () => void {
  watchers++;
  const stale = performance.now() - status.checkedAt > 4000;
  if (status.state === 'unknown' || stale) void refreshAiStatus();
  else schedule();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    watchers--;
    if (watchers <= 0 && timer) {
      clearTimeout(timer);
      timer = 0;
    }
  };
}
