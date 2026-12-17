/**
 * Client for the local Python backend (see docs/ARCHITECTURE.md "Backend API").
 * OWNER: AI frontend agent. PLACEHOLDER with the agreed API shape.
 */

export interface Health {
  ok: boolean;
  device: string;
  gpu: string | null;
  models: Record<string, { available: boolean; loaded: boolean; name: string; note?: string }>;
}

export async function health(): Promise<Health | null> {
  try {
    const r = await fetch('/api/health');
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
