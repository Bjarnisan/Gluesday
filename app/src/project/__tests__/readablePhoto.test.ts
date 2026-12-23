/** HEIC/HEIF photos go to the helper (backend/heic.py) and come back as JPEG; everything else is left alone. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readablePhoto } from '../photos';

const heicFile = () => new File([new Uint8Array([0, 0, 0, 24, ...[...'ftypheic'].map((c) => c.charCodeAt(0)), 0, 0, 0, 0])], 'IMG_1.HEIC');
const answer = (status: number, body: BodyInit, type = 'application/json') => new Response(body, { status, headers: { 'content-type': type } });

afterEach(() => vi.unstubAllGlobals());

describe('readablePhoto', () => {
  it('leaves a JPEG alone and asks nobody', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'a.heic');
    expect(await readablePhoto(jpg)).toBe(jpg);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('turns a HEIC into a JPEG of the same name', async () => {
    const fetch = vi.fn(async () => answer(200, new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg'));
    vi.stubGlobal('fetch', fetch);
    const out = await readablePhoto(heicFile());
    expect(fetch).toHaveBeenCalledWith('/api/image/heic', expect.objectContaining({ method: 'POST' }));
    expect(out).toBeInstanceOf(File);
    expect((out as File).name).toBe('IMG_1.jpg');
    expect(out.type).toBe('image/jpeg');
  });

  it('says what to do when the helper is not running, or Windows cannot read it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(readablePhoto(heicFile())).rejects.toThrow(/helper/);
    vi.stubGlobal('fetch', vi.fn(async () => answer(415, JSON.stringify({ detail: 'Install "HEIF Image Extensions"' }))));
    await expect(readablePhoto(heicFile())).rejects.toThrow(/HEIF Image Extensions/);
    vi.stubGlobal('fetch', vi.fn(async () => answer(400, JSON.stringify({ detail: 'not a HEIC/HEIF photo' }))));
    await expect(readablePhoto(heicFile())).rejects.toThrow(/could not be read as a picture/);
  });
});
