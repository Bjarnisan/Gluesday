import { describe, expect, it } from 'vitest';
import rightSrc from '../RightPanel.tsx?raw';

describe('RND-088: the render settings tab', () => {
  it("is labelled 'Light' (owner, 22 Dec: \"Yes, call it Light\")", () => {
    expect(rightSrc).toMatch(/\{ id: 'scene', label: 'Light',/);
  });
});
