/** The copy to give is checked like a saved card: a file that would not open again is not handed out. */
import { describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { createProject } from '../../model/factory';

const verdict = vi.hoisted(() => ({ value: null as { why: string; advice: string } | null, seen: 0 }));
vi.mock('../zip', async (original) => ({
  ...(await original<typeof import('../zip')>()),
  // the reader's own check (project/zip.ts)
  tooBigToOpen: (bytes: Uint8Array) => {
    verdict.seen = bytes.length;
    return verdict.value;
  },
}));

// (the first import loads much of the program: give it time on a busy computer)
describe('a copy to give to somebody: its size', { timeout: 120_000 }, () => {
  it('the finished file is shown to the reader’s check', async () => {
    const { buildGiveCopy } = await import('../giveSend');
    const made = await buildGiveCopy(createProject({ name: 'x' }), { thumbnail: false });
    expect(verdict.seen).toBe(made.bytes.length);
    expect(Object.keys(unzipSync(made.bytes))).toEqual(['project.json']);
  });

  it('a copy that would be too big to open is not made, and the person is told why', async () => {
    const { buildGiveCopy } = await import('../giveSend');
    verdict.value = { why: 'The pictures in it are too large together.', advice: 'Take away pictures you do not need.' };
    await expect(buildGiveCopy(createProject({ name: 'x' }), { thumbnail: false })).rejects.toThrow('This copy would be too big to open, so it was not made. The pictures in it are too large together. Take away pictures you do not need.');
    verdict.value = null;
  });
});
