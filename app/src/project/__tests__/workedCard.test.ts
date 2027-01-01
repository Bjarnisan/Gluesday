/** The card that stops.mjs measures with is the same every time: else two measurements are of two cards. */
import { expect, it } from 'vitest';
import { useStore } from '../../state/store';
import { BURNT, CRUMPLED, layWorkedCard, PHOTOS, STEPS } from './workedCard';

const PHOTO = { mime: 'image/jpeg', width: 4000, height: 3000 };
const text = (): string => {
  const { project, past } = useStore.getState();
  return JSON.stringify([project, past]);
};

it('150 pieces, ten photos, a burnt and a crumpled piece, a hundred steps; the same twice', () => {
  layWorkedCard(useStore, PHOTO);
  const { project, past } = useStore.getState(), first = text();
  expect(past.length).toBe(STEPS);
  expect(project.layers.length).toBeGreaterThanOrEqual(150);
  expect(new Set(project.layers.flatMap((l) => (l.kind === 'image' ? [l.sourceAssetId] : []))).size).toBe(PHOTOS.length);
  expect(project.layers.find((l) => l.id === BURNT)?.burn?.data.length).toBeGreaterThan(10_000);
  expect(project.layers.find((l) => l.id === CRUMPLED)?.fromDesk?.creased).toBeDefined();
  layWorkedCard(useStore, PHOTO);
  // (said by where they part: the whole texts are millions of letters)
  const again = text(), at = [...first].findIndex((c, i) => c !== again[i]);
  expect(at < 0 && again.length === first.length ? 'the same' : `${first.slice(Math.max(0, at - 80), at + 40)} | ${again.slice(Math.max(0, at - 80), at + 40)}`).toBe('the same');
});
