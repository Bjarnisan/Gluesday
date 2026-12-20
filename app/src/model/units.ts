import type { CanvasSpec } from './types';

export const MM_PER_INCH = 25.4;

export function pxPerMm(dpi: number): number {
  return dpi / MM_PER_INCH;
}
export function mmToPx(mm: number, dpi: number): number {
  return (mm * dpi) / MM_PER_INCH;
}
export function pxToMm(px: number, dpi: number): number {
  return (px * MM_PER_INCH) / dpi;
}

export interface CanvasPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
}

export const CANVAS_PRESETS: CanvasPreset[] = [
  { id: '5x7-portrait', name: '5 × 7 in (portrait)', widthMm: 127, heightMm: 177.8 },
  { id: '5x7-landscape', name: '7 × 5 in (landscape)', widthMm: 177.8, heightMm: 127 },
  { id: 'a6-portrait', name: 'A6 postcard (portrait)', widthMm: 105, heightMm: 148 },
  { id: 'a6-landscape', name: 'A6 postcard (landscape)', widthMm: 148, heightMm: 105 },
  { id: 'a5-portrait', name: 'A5 (portrait)', widthMm: 148, heightMm: 210 },
  { id: 'a5-landscape', name: 'A5 (landscape)', widthMm: 210, heightMm: 148 },
  { id: 'square-6', name: 'Square 6 × 6 in', widthMm: 152.4, heightMm: 152.4 },
  { id: '4x6-landscape', name: '6 × 4 in photo (landscape)', widthMm: 152.4, heightMm: 101.6 },
];

/** A card of any size (the photo card): presetId 'custom', rounded to whole pixels and never smaller than 1 px. */
export function canvasFromSize(widthMm: number, heightMm: number, dpi = 300): CanvasSpec {
  return {
    presetId: 'custom',
    dpi,
    widthPx: Math.max(1, Math.round(mmToPx(widthMm, dpi))),
    heightPx: Math.max(1, Math.round(mmToPx(heightMm, dpi))),
  };
}

export function canvasFromPreset(presetId: string, dpi = 300): CanvasSpec {
  const p = CANVAS_PRESETS.find((c) => c.id === presetId) ?? CANVAS_PRESETS[0];
  return {
    presetId: p.id,
    dpi,
    widthPx: Math.round(mmToPx(p.widthMm, dpi)),
    heightPx: Math.round(mmToPx(p.heightMm, dpi)),
  };
}
