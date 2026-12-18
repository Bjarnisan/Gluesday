/**
 * State operations of the piece defaults (state/pieceDefaults.ts): the card-wide defaults with undo, and the
 * follow / custom choice of pieces. One undo step per call, a slider drag is one step, the last cleared field removes
 * the key, a new piece follows (stores no look).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { endCoalesce, useStore } from '../store';
import {
  effectiveDefault,
  followState,
  makePiecesFollow,
  ownCount,
  setFollow,
  setPieceDefault,
} from '../pieceDefaults';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getStyle } from '../../model/styles';
import type { Layer, Project } from '../../model/types';

const st = () => useStore.getState();
const proj = (): Project => st().project;
const layer = (id: string): Layer => proj().layers.find((l) => l.id === id)!;

interface Card {
  image: Layer;
  text: Layer;
  shape: Layer;
  tape: Layer;
  glue: Layer;
  ids: string[];
}

/** A diorama card with five layers, opened clean (no history). */
function open(styleId = 'diorama'): Card {
  const p = createProject({ styleId, dpi: 60 });
  const image = createImageLayer(p, { sourceAssetId: 'a_src', maskAssetId: null, crop: { x: 0, y: 0, w: 100, h: 100 } });
  const text = createTextLayer(p, 'NOEL');
  const shape = createShapeLayer(p, 'star');
  const tape = createTapeLayer(p, 10, 10);
  const glue = createGlueLayer(p);
  p.layers = [image, text, shape, tape, glue];
  st().setProject(p, { resetHistory: true });
  endCoalesce();
  return { image, text, shape, tape, glue, ids: [image.id, text.id, shape.id] };
}

beforeEach(() => {
  endCoalesce();
});

describe('setPieceDefault', () => {
  it('sets a default, labels the undo step and Ctrl+Z restores', () => {
    open();
    expect(proj().pieceDefaults).toBeUndefined();
    expect(setPieceDefault('skill', 0.25)).toBe(true);
    expect(proj().pieceDefaults).toEqual({ skill: 0.25 });
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Default skill: Kindergarten');
    expect(st().dirty).toBe(true);
    st().undo();
    expect(proj().pieceDefaults).toBeUndefined();
    expect('pieceDefaults' in proj()).toBe(false);
    st().redo();
    expect(proj().pieceDefaults).toEqual({ skill: 0.25 });
  });

  it('sets the glue type with the glue type name in the label', () => {
    open();
    setPieceDefault('glueType', 'glue-stick');
    expect(proj().pieceDefaults).toEqual({ glueType: 'glue-stick' });
    expect(st().past[0].label).toBe('Default attachment: Glue stick');
    setPieceDefault('glueType', 'foam-pads');
    expect(st().past).toHaveLength(2);
    expect(st().past[1].label).toBe('Default attachment: Foam pads');
  });

  it('keeps the other field when one changes', () => {
    open();
    setPieceDefault('skill', 0.75);
    setPieceDefault('glueType', 'pva');
    expect(proj().pieceDefaults).toEqual({ skill: 0.75, glueType: 'pva' });
    setPieceDefault('skill', undefined);
    expect(proj().pieceDefaults).toEqual({ glueType: 'pva' });
  });

  it('clearing the last field removes pieceDefaults entirely; undo brings it back', () => {
    open();
    setPieceDefault('skill', 0.5);
    setPieceDefault('glueType', 'pva');
    setPieceDefault('skill', undefined);
    expect('pieceDefaults' in proj()).toBe(true);
    setPieceDefault('glueType', undefined);
    expect('pieceDefaults' in proj()).toBe(false);
    expect(st().past[st().past.length - 1].label).toBe("Default attachment: the style's own");
    st().undo();
    expect(proj().pieceDefaults).toEqual({ glueType: 'pva' });
  });

  it('a change that changes nothing makes no undo step', () => {
    open();
    expect(setPieceDefault('skill', undefined)).toBe(false); // nothing to clear
    expect(setPieceDefault('glueType', undefined)).toBe(false);
    setPieceDefault('skill', 0.5);
    const n = st().past.length;
    expect(setPieceDefault('skill', 0.5)).toBe(false); // the same value
    expect(setPieceDefault('skill', 0.501)).toBe(false); // rounds to the same value
    expect(st().past).toHaveLength(n);
  });

  it('rounds the skill to two decimals, clamps it, and ignores a value that is not a number or an unknown glue id', () => {
    open();
    setPieceDefault('skill', 0.123456);
    expect(proj().pieceDefaults).toEqual({ skill: 0.12 });
    setPieceDefault('skill', 9);
    expect(proj().pieceDefaults).toEqual({ skill: 1 });
    const n = st().past.length;
    expect(setPieceDefault('skill', NaN)).toBe(false);
    // @ts-expect-error an id that does not exist
    expect(setPieceDefault('glueType', 'superglue')).toBe(false);
    expect(proj().pieceDefaults).toEqual({ skill: 1 });
    expect(st().past).toHaveLength(n);
  });

  it('a slider drag with coalesce is ONE undo step, named after the value it ended on', () => {
    open();
    setPieceDefault('skill', 0.1, { coalesce: true });
    setPieceDefault('skill', 0.3, { coalesce: true });
    setPieceDefault('skill', 0.5, { coalesce: true });
    expect(st().past).toHaveLength(1);
    expect(proj().pieceDefaults).toEqual({ skill: 0.5 });
    expect(st().past[0].label).toBe('Default skill: Weekend crafter');
    st().undo();
    expect(proj().pieceDefaults).toBeUndefined();
  });

  it('a key press right after a drag joins the drag (same coalesce run); a new drag after endCoalesce is a new step', () => {
    open();
    setPieceDefault('skill', 0.4, { coalesce: true });
    setPieceDefault('skill', 0.41, { coalesce: true }); // arrow key
    expect(st().past).toHaveLength(1);
    endCoalesce(); // pointer up
    setPieceDefault('skill', 0.8, { coalesce: true });
    expect(st().past).toHaveLength(2);
    st().undo();
    expect(proj().pieceDefaults).toEqual({ skill: 0.41 });
  });

  it('an edit of another kind between two drags ends the run', () => {
    open();
    setPieceDefault('skill', 0.4, { coalesce: true });
    setPieceDefault('glueType', 'pva'); // not coalesced: its own step
    setPieceDefault('skill', 0.6, { coalesce: true });
    expect(st().past).toHaveLength(3);
  });

  it('without coalesce every call is its own step', () => {
    open();
    setPieceDefault('skill', 0.1);
    setPieceDefault('skill', 0.2);
    expect(st().past).toHaveLength(2);
  });
});

describe('effectiveDefault', () => {
  it('is the project default when set, else the style\'s base value', () => {
    open('diorama');
    expect(effectiveDefault(proj(), 'skill')).toBe(getStyle('diorama').look.cut.skill);
    expect(effectiveDefault(proj(), 'glueType')).toBe('foam-pads');
    setPieceDefault('skill', 0.9);
    setPieceDefault('glueType', 'none');
    expect(effectiveDefault(proj(), 'skill')).toBe(0.9);
    expect(effectiveDefault(proj(), 'glueType')).toBe('none');
  });
});

describe('followState, setFollow, ownCount, makePiecesFollow', () => {
  it('a new piece has an empty look: it follows everything', () => {
    const c = open();
    for (const l of [c.image, c.text, c.shape, c.tape, c.glue]) expect(l.look).toEqual({});
    expect(followState(proj(), [c.image], 'cut', 'skill')).toBe('follow');
    expect(followState(proj(), [c.image, c.text, c.shape], 'glue', 'type')).toBe('follow');
    expect(ownCount(proj(), 'cut', 'skill')).toBe(0);
  });

  it('a piece that stores a value is custom, one of several is mixed', () => {
    const c = open();
    st().updateProject((d) => {
      d.layers[0].look = { cut: { skill: 0.9 } };
    });
    expect(followState(proj(), [layer(c.image.id)], 'cut', 'skill')).toBe('custom');
    expect(followState(proj(), [layer(c.image.id), layer(c.text.id)], 'cut', 'skill')).toBe('mixed');
    expect(followState(proj(), [layer(c.text.id), layer(c.shape.id)], 'cut', 'skill')).toBe('follow');
    // the other field is not affected
    expect(followState(proj(), [layer(c.image.id)], 'glue', 'type')).toBe('follow');
    // all selected pieces custom
    st().updateProject((d) => {
      for (const l of d.layers) l.look = { cut: { skill: 0.9 } };
    });
    expect(followState(proj(), proj().layers, 'cut', 'skill')).toBe('custom'); // tape and glue are not counted
  });

  it('tape and glue layers are not counted, and a selection of only those follows', () => {
    const c = open();
    st().updateProject((d) => {
      d.layers[3].look = { cut: { skill: 0.9 } };
    });
    expect(followState(proj(), [layer(c.tape.id)], 'cut', 'skill')).toBe('follow');
    expect(followState(proj(), [layer(c.tape.id), layer(c.image.id)], 'cut', 'skill')).toBe('follow');
    expect(ownCount(proj(), 'cut', 'skill')).toBe(0);
  });

  it('setFollow custom stores each piece\'s CURRENT effective value, so nothing changes visibly; one undo step; the label names it', () => {
    const c = open('diorama');
    setPieceDefault('skill', 0.9);
    setPieceDefault('glueType', 'hot-glue');
    const before = c.ids.map((id) => resolveLook(proj(), layer(id)));
    const n = st().past.length;
    setFollow(c.ids, 'cut', 'skill', false);
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Skill: custom');
    for (const id of c.ids) expect(layer(id).look.cut?.skill).toBe(0.9);
    expect(c.ids.map((id) => resolveLook(proj(), layer(id)))).toEqual(before);
    // the stored value now stays when the default changes
    setPieceDefault('skill', 0.1);
    for (const id of c.ids) expect(resolveLook(proj(), layer(id)).cut.skill).toBe(0.9);
    expect(followState(proj(), c.ids.map(layer), 'cut', 'skill')).toBe('custom');
    st().undo(); // the default
    st().undo(); // setFollow
    expect(c.ids.every((id) => layer(id).look.cut === undefined)).toBe(true);
  });

  it('setFollow custom on a mixed selection keeps each piece\'s own value and fills the rest with their current value', () => {
    const c = open('scrapbook'); // shapes have their own per-kind skill in this style
    st().updateProject((d) => {
      d.layers[0].look = { cut: { skill: 0.05 } };
    });
    const shapeSkill = resolveLook(proj(), layer(c.shape.id)).cut.skill;
    const textSkill = resolveLook(proj(), layer(c.text.id)).cut.skill;
    expect(shapeSkill).not.toBe(textSkill); // the style differs per kind
    setFollow(c.ids, 'cut', 'skill', false);
    expect(layer(c.image.id).look.cut?.skill).toBe(0.05); // its own value is kept
    expect(layer(c.shape.id).look.cut?.skill).toBe(shapeSkill);
    expect(layer(c.text.id).look.cut?.skill).toBe(textSkill);
  });

  it('setFollow follow deletes the stored value; an emptied section goes with it; one undo step; glue type works the same', () => {
    const c = open();
    st().updateProject((d) => {
      d.layers[0].look = { cut: { skill: 0.9 }, glue: { type: 'pva' } };
      d.layers[1].look = { cut: { skill: 0.2, roughness: 0.5 } };
    });
    const n = st().past.length;
    setFollow([c.image.id, c.text.id], 'cut', 'skill', true);
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Skill: follow the default');
    expect(layer(c.image.id).look).toEqual({ glue: { type: 'pva' } }); // the cut section is gone
    expect(layer(c.text.id).look).toEqual({ cut: { roughness: 0.5 } }); // the other field stays
    setFollow([c.image.id], 'glue', 'type', true);
    expect(layer(c.image.id).look).toEqual({});
    expect(st().past[st().past.length - 1].label).toBe('Stuck down with: follow the default');
    st().undo();
    expect(layer(c.image.id).look).toEqual({ glue: { type: 'pva' } });
  });

  it('setFollow ignores tape and glue layers and unknown ids, and makes no step when nothing changes', () => {
    const c = open();
    const n = st().past.length;
    setFollow([c.tape.id, c.glue.id, 'nope'], 'cut', 'skill', false);
    setFollow([c.image.id], 'cut', 'skill', true); // already follows
    setFollow([], 'cut', 'skill', true);
    expect(st().past).toHaveLength(n);
    expect(layer(c.tape.id).look).toEqual({});
    expect(layer(c.glue.id).look).toEqual({});
  });

  it('ownCount counts image, text and shape pieces with a stored value', () => {
    const c = open();
    st().updateProject((d) => {
      d.layers[0].look = { cut: { skill: 0.9 } };
      d.layers[2].look = { cut: { skill: 0.1 } };
      d.layers[3].look = { cut: { skill: 0.1 } }; // tape: not counted
      d.layers[1].look = { glue: { type: 'pva' } };
    });
    expect(ownCount(proj(), 'cut', 'skill')).toBe(2);
    expect(ownCount(proj(), 'glue', 'type')).toBe(1);
    expect(ownCount(proj(), 'glue', 'amount')).toBe(0);
    void c;
  });

  it('makePiecesFollow clears that one field on every piece, in one undo step, and keeps the rest', () => {
    const c = open();
    st().updateProject((d) => {
      d.layers[0].look = { cut: { skill: 0.9, tool: 'knife' }, glue: { type: 'pva' } };
      d.layers[1].look = { cut: { skill: 0.2 } };
      d.layers[2].look = { glue: { type: 'none' } };
    });
    const n = st().past.length;
    expect(makePiecesFollow('cut', 'skill')).toBe(2);
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Skill: every piece follows the default');
    expect(layer(c.image.id).look).toEqual({ cut: { tool: 'knife' }, glue: { type: 'pva' } });
    expect(layer(c.text.id).look).toEqual({});
    expect(layer(c.shape.id).look).toEqual({ glue: { type: 'none' } });
    expect(ownCount(proj(), 'cut', 'skill')).toBe(0);
    expect(makePiecesFollow('cut', 'skill')).toBe(0); // nothing left: no step
    expect(st().past).toHaveLength(n + 1);
    st().undo();
    expect(ownCount(proj(), 'cut', 'skill')).toBe(2);
  });

  it('the project defaults are not touched by Follow, Custom or Make them follow', () => {
    const c = open();
    setPieceDefault('skill', 0.7);
    setFollow(c.ids, 'cut', 'skill', false);
    makePiecesFollow('cut', 'skill');
    expect(proj().pieceDefaults).toEqual({ skill: 0.7 });
  });
});
