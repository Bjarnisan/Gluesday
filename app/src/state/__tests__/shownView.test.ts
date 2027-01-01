/** What the page lays over the card goes with the picture on the screen, not with the wheel (NFR-189). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followPictures, NO_PICTURE_MS, shownProject, shownView, viewAsked, viewDrawn } from '../shownView';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { useStore } from '../store';

const A = { zoom: 1, panX: 10, panY: 20 }, B = { zoom: 1.5, panX: 4, panY: 5 }, C = { zoom: 2, panX: 0, panY: 1 };
const ask = (v: typeof A): void => (useStore.getState().setUi(v), viewAsked());
let off = (): void => {}, can = true;

beforeEach(() => {
  vi.useFakeTimers();
  can = true;
  ask(A);
  off = followPictures(() => can);
});
afterEach(() => (off(), vi.useRealTimers()));

it('stays with the picture until the next one is drawn, and then takes that one, not the newest view', () => {
  ask(B);
  expect(shownView()).toEqual(A);
  ask(C);
  viewDrawn(B);
  expect(shownView()).toEqual(B);
  viewDrawn(C);
  expect(shownView()).toEqual(C);
});

it('is the same object while nothing moves (a page drawn from it is not drawn again)', () => {
  const v = shownView();
  viewDrawn({ ...A });
  expect(shownView()).toBe(v);
});

it('follows the store at once while no picture can be drawn, and when nobody draws', () => {
  can = false;
  ask(B);
  expect(shownView()).toEqual(B);
  off();
  ask(C);
  expect(shownView()).toEqual(C);
});

it('goes on without the picture when none comes', () => {
  ask(B);
  vi.advanceTimersByTime(NO_PICTURE_MS - 1);
  expect(shownView()).toEqual(A);
  vi.advanceTimersByTime(2);
  expect(shownView()).toEqual(B);
});

describe('where the pieces lie (NFR-189): the outline goes with the piece in the picture, not a picture ahead of it', () => {
  const now = (): Project => useStore.getState().project, x = (p: Project): number => p.layers[0].transform.x;
  const change = (f: (p: Project) => void): void => (useStore.getState().updateProject(f as never, { label: 'x' }), viewAsked());
  const move = (to: number): void => change((p) => void (p.layers[0].transform.x = to));
  beforeEach(() => {
    const p = createProject();
    p.layers = [createShapeLayer(p, 'star'), createShapeLayer(p, 'heart')];
    p.layers[0].transform.x = 100;
    useStore.getState().setProject(p);
    viewDrawn(A, now());
  });

  it('in a drag it stays with the picture until the next one is drawn, and then takes that one', () => {
    move(110);
    const first = now();
    expect(x(shownProject())).toBe(100);
    move(120);
    viewDrawn(A, first);
    expect(x(shownProject())).toBe(110);
    viewDrawn(A, now());
    expect(shownProject()).toBe(now());
    change((p) => void Object.assign(p.layers[0].transform, { rotation: 1, scale: 2 }));
    expect(shownProject().layers[0].transform.scale).toBe(1);
  });

  it('what is no move is there at once: a new piece, one taken away, another cut, another card', () => {
    for (const f of [(p: Project) => void p.layers.push(createShapeLayer(p, 'circle')), (p: Project) => void p.layers.pop(), (p: Project) => void (p.layers[0].look = { cut: { skill: 1 } })]) {
      change(f);
      expect(shownProject()).toBe(now());
      viewDrawn(A, now());
    }
    useStore.getState().setProject(createProject());
    expect(shownProject()).toBe(now());
  });

  it('goes on without the picture when none comes, or none can', () => {
    move(110);
    vi.advanceTimersByTime(NO_PICTURE_MS - 1);
    expect(x(shownProject())).toBe(100);
    vi.advanceTimersByTime(2);
    expect(x(shownProject())).toBe(110);
    move(120);
    can = false;
    expect(x(shownProject())).toBe(120);
  });
});
