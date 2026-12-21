import { describe, expect, it } from 'vitest';
import { isRemoteImageOnly, pasteDecision, pickClipboardImage, readClipboardImage, shouldHandlePaste } from '../clipboardPaste';

const png = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });
const txt = new File(['x'], 'a.txt', { type: 'text/plain' });
const B64 = btoa('hello');

describe('pickClipboardImage', () => {
  it('null for nothing', () => {
    expect(pickClipboardImage(null)).toBeNull();
    expect(pickClipboardImage({})).toBeNull();
  });
  it('takes an image file, skipping others', () => {
    expect(pickClipboardImage({ files: [txt, png] })).toBe(png);
  });
  it('takes an image item', () => {
    const items = [{ kind: 'string', type: 'text/plain', getAsFile: () => null }, { kind: 'file', type: 'image/webp', getAsFile: () => png }];
    expect(pickClipboardImage({ files: [], items })).toBe(png);
  });
  it('decodes a data: URI in html', () => {
    const f = pickClipboardImage({ getData: (t) => (t === 'text/html' ? `<p><img alt="" src="data:image/jpeg;base64,${B64}"></p>` : '') });
    expect(f?.type).toBe('image/jpeg');
    expect(f?.name.endsWith('.jpg')).toBe(true);
  });
  it('never takes a remote url', () => {
    const dt = { getData: (t: string) => (t === 'text/html' ? '<img src="https://x.test/a.png">' : '') };
    expect(pickClipboardImage(dt)).toBeNull();
    expect(isRemoteImageOnly(dt)).toBe(true);
  });
  it('survives a throwing getData', () => {
    expect(pickClipboardImage({ getData: () => { throw new Error('no'); } })).toBeNull();
  });
});

describe('guard and rule order', () => {
  it('focus guard', () => {
    expect(shouldHandlePaste({ defaultPrevented: false, typingTarget: false, dialogOpen: false })).toBe(true);
    expect(shouldHandlePaste({ defaultPrevented: false, typingTarget: true, dialogOpen: false })).toBe(false);
    expect(shouldHandlePaste({ defaultPrevented: true, typingTarget: false, dialogOpen: false })).toBe(false);
    expect(shouldHandlePaste({ defaultPrevented: false, typingTarget: false, dialogOpen: true })).toBe(false);
  });
  it('image beats internal clipboard', () => {
    expect(pasteDecision(png, true)).toBe('image');
    expect(pasteDecision(null, true)).toBe('internal');
    expect(pasteDecision(null, false)).toBe('none');
  });
});

describe('readClipboardImage', () => {
  it('reads an image', async () => {
    const clip = { read: async () => [{ types: ['text/plain', 'image/png'], getType: async () => new Blob([new Uint8Array([1])], { type: 'image/png' }) }] } as unknown as Clipboard;
    const r = await readClipboardImage(clip);
    expect(r.file?.type).toBe('image/png');
  });
  it('no picture is not denied', async () => {
    const clip = { read: async () => [{ types: ['text/plain'], getType: async () => new Blob() }] } as unknown as Clipboard;
    expect(await readClipboardImage(clip)).toEqual({ file: null, denied: false });
  });
  it('denial never throws', async () => {
    const clip = { read: async () => { throw new DOMException('no', 'NotAllowedError'); } } as unknown as Clipboard;
    expect(await readClipboardImage(clip)).toEqual({ file: null, denied: true });
    expect((await readClipboardImage(undefined)).denied).toBe(true);
  });
});
