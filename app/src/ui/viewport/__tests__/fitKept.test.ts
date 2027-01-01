/** A fit goes by the size the view had last, and is done again in the same picture if the view turns out to have another (ui/viewport/viewActions.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../../state/store';
import { registerViewportElement, zoomToFit } from '../viewActions';

let tell: () => void = () => {};
class Watch {
  constructor(fn: () => void) { tell = fn; }
  observe(): void {}
  disconnect(): void {}
}
const view = () => { const { zoom, panX, panY } = useStore.getState().ui; return [zoom, panX, panY]; };
/** An element that counts how often its size is asked for. */
const element = (w: number, h: number) => {
  const size = { w, h, asked: 0 };
  return { size, el: { get clientWidth() { size.asked++; return size.w; }, get clientHeight() { return size.h; } } as unknown as HTMLElement };
};
const pictures: (() => void)[] = [];
const picture = async (): Promise<void> => { pictures.splice(0).forEach((f) => f()); await new Promise((ok) => setTimeout(ok, 10)); };

afterEach(() => { registerViewportElement(null); vi.unstubAllGlobals(); pictures.length = 0; });

describe('a fit', () => {
  it('asks nothing of the page once the size is known, and is the same as one that asks', () => {
    const { size, el } = element(900, 700);
    registerViewportElement(el); // (no observer: it has to ask)
    zoomToFit();
    const asked = view();
    vi.stubGlobal('ResizeObserver', Watch);
    registerViewportElement(el);
    tell();
    useStore.getState().setUi({ zoom: 1, panX: 0, panY: 0 });
    size.asked = 0;
    zoomToFit();
    expect(size.asked).toBe(0);
    expect(view()).toEqual(asked);
  });

  it('is done again before the picture if the size had changed with the card, and only then', async () => {
    vi.stubGlobal('ResizeObserver', Watch);
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => pictures.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { size, el } = element(900, 700);
    registerViewportElement(el);
    tell();
    size.w = 600;
    zoomToFit();
    const narrow = view();
    tell();
    expect(view()).not.toEqual(narrow);
    const right = view();
    zoomToFit();
    expect(view()).toEqual(right);
    await picture();
    // (the window is made narrower later: the card stays where the hand left it, as ever)
    size.w = 500;
    tell();
    expect(view()).toEqual(right);
  });
});
