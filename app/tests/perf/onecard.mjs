/**
 * The card of onepiece.mjs and pagepicture.mjs: 40 pieces or 150 (the top ones of src/project/__tests__/workedCard.ts, or all), with two words
 * of lettering (`word`), a photo of two megapixels (`photo`) and a heart (`heart`) on top, held by nothing. The same card every time.
 * Afterwards `window.__card(n)` lays it.
 */
export const readyCard = (page) => page.evaluate(async () => {
  const { layWorkedCard, PHOTOS, seeded } = window.__stopsParts?.card ?? (await import('/src/project/__tests__/workedCard.ts'));
  const W = 1600, H = 1200, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), rnd = seeded(3);
  for (let k = 0; k < 900; k++) { g.fillStyle = `hsl(${360 * rnd()} 60% ${30 + 50 * rnd()}%)`; g.fillRect(W * rnd(), H * rnd(), 220 * rnd(), 160 * rnd()); }
  const jpg = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  for (const id of PHOTOS) window.__projectIO.assets.registerAsset({ id, kind: 'source', name: id, mime: 'image/jpeg', width: W, height: H, createdAt: 0 }, jpg);
  layWorkedCard(window.__store, { mime: 'image/jpeg', width: W, height: H });
  const all = structuredClone(window.__store.getState().project);
  /** The card of so many pieces, the three that are worked on among them, on top and held by nothing. */
  window.__card = (n) => {
    const p = structuredClone(all), { widthPx: w, heightPx: h } = p.canvas, of = (id) => structuredClone(all.layers.find((l) => l.id === id)), word = of('s138'), photo = of('s141');
    Object.assign(word, { id: 'word', name: 'Lettering', text: 'Merry Christmas', transform: { ...word.transform, x: 0.5 * w, y: 0.66 * h, rotation: 0.05 } });
    Object.assign(photo, { id: 'photo', name: 'Photo', crop: { x: 100, y: 100, w: 1300, h: 950 }, transform: { ...photo.transform, x: 0.25 * w, y: 0.85 * h, rotation: 0.1, scale: 0.25 * photo.transform.scale } });
    p.id = `p_${n}`;
    p.layers = [...p.layers.filter((l) => l.id !== 's149').slice(-(n - 3)), photo, word, { ...of('s149'), id: 'heart', name: 'Heart' }];
    const ids = new Set(p.layers.map((l) => l.id));
    for (const k of Object.keys(p.groups.parent)) if (!ids.has(k) && !p.groups.list.some((q) => q.id === k)) delete p.groups.parent[k];
    p.groups.list = p.groups.list.filter((q) => Object.values(p.groups.parent).includes(q.id));
    if (!p.groups.list.length) delete p.groups;
    window.__store.getState().setProject(p, { savedName: 'One piece' });
  };
});
