/**
 * Quick 2D previews of the cut-out fonts for pickers. OWNER: fonts agent.
 * PLACEHOLDER signature.
 */
export async function renderFontPreview(fontId: string, text: string, opts: { height: number; colors?: string[]; background?: string } = { height: 48 }): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.height = opts.height;
  c.width = Math.round(opts.height * Math.max(1, text.length) * 0.7);
  const g = c.getContext('2d')!;
  if (opts.background) {
    g.fillStyle = opts.background;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.fillStyle = opts.colors?.[0] ?? '#b3202a';
  g.font = `${Math.round(opts.height * 0.75)}px "Archivo Black"`;
  g.textBaseline = 'middle';
  g.fillText(text, 4, c.height / 2);
  void fontId;
  return c;
}
