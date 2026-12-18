/**
 * (UI-L3) The UI reads CAPTURE_CAPS.drawn (captureCaps.ts): every control the Camera section shows for a SHIPPED
 * feature must be in the renderer's CAPTURE_DRAWN, or reading `drawn` would hide a control that works.
 * (This test loads render code: CaptureStage.ts is pure at import time.)
 */
import { describe, expect, it } from 'vitest';
import type { CaptureSettings } from '../../../model/types';
import { captureFinish, captureFor, type DeepPartial } from '../../../model/capture';
import { CAPTURE_CAPS, CAPTURE_DRAWN } from '../../../render/capture/CaptureStage';
import { cameraLayout } from '../scene/captureUi';

function shippedVariants(): CaptureSettings[] {
  const out: CaptureSettings[] = [];
  const add = (mode: CaptureSettings['mode'], over: DeepPartial<CaptureSettings> = {}) => out.push(captureFor(mode, over));
  add('clean');
  for (const body of ['dslr', 'compact'] as const) add('camera', { camera: { body } });
  add('phone');
  for (const stock of ['colour', 'tungsten', 'bw', 'highspeed', 'disposable', 'instant', 'toy'] as const) {
    add('film', { film: { stock } });
    add('film', { film: { stock, stamp: { show: true }, flash: true } });
  }
  for (const kind of ['colour', 'photocopy'] as const) for (const showBed of [false, true]) add('scanner', { scanner: { kind, showBed } });
  return out;
}

describe('CAPTURE_DRAWN covers the shipped controls (UI-L3)', () => {
  it('every control of a shipped feature is drawn', () => {
    const missing = new Set<string>();
    for (const c of shippedVariants())
      for (const table of [false, true]) {
        const L = cameraLayout(c, captureFinish(c, table), CAPTURE_CAPS.shipped, 'mood');
        if (!L.modeShipped) continue;
        for (const ctl of [L.typeRow, L.framingRow, ...L.primary, ...L.more]) if (ctl && !CAPTURE_DRAWN.has(ctl.id)) missing.add(ctl.id);
        if (L.seeded && !CAPTURE_DRAWN.has('seed')) missing.add('seed');
      }
    expect([...missing]).toEqual([]);
  });

  it('the device white balance is drawn', () => {
    expect(CAPTURE_DRAWN.has('wb.device')).toBe(true);
  });
});
