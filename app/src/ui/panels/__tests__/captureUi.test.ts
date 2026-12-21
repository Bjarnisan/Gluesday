/**
 * The Camera section's layout (ui/panels/scene/captureUi.ts): the [RV14] control budget for every mode and type with
 * every feature forced shipped, tooltips on every control, generic names, undo labels, and the shipped filter
 * (tiles, chips and controls whose feature the renderer has not shipped are hidden).
 */
import { describe, expect, it } from 'vitest';
import type { CaptureMode, CaptureSettings } from '../../../model/types';
import { CAPTURE_MODES } from '../../../model/types';
import { CAPTURE_PHASE, captureFinish, captureFor, featuresThrough, type CaptureFeature, type DeepPartial, type WhiteBalanceChoice } from '../../../model/capture';
import { THUMB_FX } from '../../kit/thumbFx';
import {
  CAPTURE_FX,
  GALLERY_COLUMNS,
  MODE_GROUPS,
  MODE_META,
  THUMB_FILES,
  cameraLayout,
  coalesceKey,
  controlRows,
  galleryGroups,
  layoutStrings,
  pickMode,
  undoLabel,
  visibleRows,
  type CameraLayout,
  type CapControl,
} from '../scene/captureUi';

const ALL = featuresThrough('C');
const A = featuresThrough('A');
/** What today's finish pass draws (captureCaps.ts FALLBACK_SHIPPED; repeated here: that module loads render code). */
const TODAY = new Set<CaptureFeature>(['clean', 'camera', 'camera.dslr', 'scanner', 'scanner.colour']);
const LEGACY = new Set(['clean.vignette', 'clean.grain', 'camera.vignette', 'camera.noise', 'scanner.noise']);
const WB: WhiteBalanceChoice[] = ['mood', 'device', 'manual'];

/** Every mode with every type, framing and the switches that change the control set. */
function variants(): { name: string; c: CaptureSettings }[] {
  const out: { name: string; c: CaptureSettings }[] = [];
  const add = (mode: CaptureMode, over: DeepPartial<CaptureSettings> = {}, tag = '') => out.push({ name: `${mode}${tag}`, c: captureFor(mode, over) });
  add('clean');
  for (const body of ['dslr', 'compact'] as const) add('camera', { camera: { body } }, `/${body}`);
  add('phone');
  for (const stock of ['colour', 'tungsten', 'bw', 'highspeed', 'disposable', 'instant', 'toy'] as const) {
    add('film', { film: { stock } }, `/${stock}`);
    add('film', { film: { stock, stamp: { show: true }, flash: true } }, `/${stock}+stamp+flash`);
  }
  for (const kind of ['colour', 'photocopy'] as const) {
    add('scanner', { scanner: { kind } }, `/${kind}`);
    add('scanner', { scanner: { kind, showBed: true } }, `/${kind}+bed`);
  }
  for (const framing of ['card', 'frame'] as const) {
    add('vhs', { vhs: { framing } }, `/${framing}`);
    for (const signal of ['rgb', 'composite', 'vhs'] as const) for (const content of ['card', 'retro'] as const) add('crt', { crt: { framing, signal, content } }, `/${framing}/${signal}/${content}`);
    for (const variant of ['colours256', 'colours16', 'paint', 'onebit', 'pixel'] as const) add('retro', { retro: { framing, variant } }, `/${framing}/${variant}`);
  }
  for (const variant of ['studio', 'clay', 'early3d'] as const) for (const backdrop of ['cove', 'colour', 'table', 'checker'] as const) for (const light of ['softbox', 'mine'] as const) add('render', { render: { variant, backdrop, light } }, `/${variant}/${backdrop}/${light}`);
  for (const process of ['sepia', 'cyanotype', 'tintype'] as const) add('antique', { antique: { process, border: true } }, `/${process}`);
  return out;
}

function layouts(shipped: ReadonlySet<CaptureFeature>): { name: string; L: CameraLayout }[] {
  const out: { name: string; L: CameraLayout }[] = [];
  for (const { name, c } of variants())
    for (const table of [false, true])
      for (const wb of WB) out.push({ name: `${name} table=${table} wb=${wb}`, L: cameraLayout(c, captureFinish(c, table), shipped, wb) });
  return out;
}

const controls = (L: CameraLayout): CapControl[] => [L.typeRow, L.framingRow, ...L.primary, ...L.more].filter((x): x is CapControl => !!x);

describe('control budget [RV14] (every feature forced shipped)', () => {
  const all = layouts(ALL);

  it('covers every mode', () => {
    expect(new Set(all.map((x) => x.L.view.mode))).toEqual(new Set(CAPTURE_MODES));
    expect(all.length).toBeGreaterThan(300);
  });

  it('at most 4 primary controls, at most one type and one framing chip row', () => {
    for (const { name, L } of all) {
      expect(L.primary.length, name).toBeLessThanOrEqual(4);
      expect(L.modeShipped, name).toBe(true);
    }
  });

  it('at most 8 visible rows with the gallery collapsed and More closed, in every state', () => {
    let max = 0;
    for (const { name, L } of all) {
      const n = visibleRows(L);
      max = Math.max(max, n);
      expect(n, name).toBeLessThanOrEqual(8);
    }
    expect(max).toBe(8); // the fullest modes (film, CRT, 90s art) use the whole budget
  });

  it('the design §10 counts: Clean 4, Modern camera 7, digicam 7, Phone 6, Film 8, Colour scan 6, Photocopy 6 (no table)', () => {
    const rows = (mode: CaptureMode, over: DeepPartial<CaptureSettings>, table: boolean) => {
      const c = captureFor(mode, over);
      return visibleRows(cameraLayout(c, captureFinish(c, table), ALL, 'mood'));
    };
    expect(rows('clean', {}, true)).toBe(4);
    expect(rows('camera', { camera: { body: 'dslr' } }, true)).toBe(7);
    expect(rows('camera', { camera: { body: 'compact' } }, true)).toBe(7);
    expect(rows('phone', {}, true)).toBe(6);
    expect(rows('film', { film: { stock: 'colour' } }, true)).toBe(8);
    expect(rows('film', { film: { stock: 'disposable' } }, true)).toBe(8);
    expect(rows('scanner', { scanner: { kind: 'colour' } }, false)).toBe(6);
    expect(rows('scanner', { scanner: { kind: 'photocopy' } }, false)).toBe(6);
    // the scanner's Table toggle only while a legacy table is on [RV2]
    expect(rows('scanner', { scanner: { kind: 'colour' } }, true)).toBe(7);
  });

  it('chip rows wrap into at most 2 rows (7 film stocks: 4 columns)', () => {
    for (const { name, L } of all) for (const c of [L.typeRow, L.framingRow]) if (c) expect(controlRows(c), name).toBeLessThanOrEqual(2);
    const film = cameraLayout(captureFor('film'), captureFinish(captureFor('film'), false), ALL, 'mood');
    expect(film.typeRow!.options).toHaveLength(7);
    expect(film.typeRow!.columns).toBe(4);
    const filmA = cameraLayout(captureFor('film'), captureFinish(captureFor('film'), false), A, 'mood');
    expect(filmA.typeRow!.options).toHaveLength(6);
    expect(filmA.typeRow!.columns).toBe(3);
  });

  it('the expanded gallery shows 3 tiles per row under its headings', () => {
    expect(GALLERY_COLUMNS).toBe(3);
    const g = galleryGroups(ALL);
    expect(g.map((x) => x.name)).toEqual(['Cameras', 'Screens and tape', 'Copies and renders']);
    expect(g.flatMap((x) => x.modes).sort()).toEqual([...CAPTURE_MODES].sort());
  });
});

describe('tooltips, names and undo labels', () => {
  const all = layouts(ALL);

  it('every control, chip and option has a label and a tooltip; ids are unique', () => {
    for (const { name, L } of all) {
      const ids = new Set<string>();
      for (const c of controls(L)) {
        expect(c.label.trim(), `${name} ${c.id}`).not.toBe('');
        expect(c.hint.trim().length, `${name} ${c.id} tooltip`).toBeGreaterThan(8);
        if (c.kind === 'chips' || c.kind === 'select') for (const o of c.options) expect(o.hint.trim(), `${name} ${c.id}=${o.value}`).not.toBe('');
        expect(ids.has(c.id), `${name} duplicate ${c.id}`).toBe(false);
        ids.add(c.id);
      }
      for (const n of L.notes) if (n.action) expect(n.action.hint.trim()).not.toBe('');
    }
    for (const m of CAPTURE_MODES) expect(MODE_META[m].description.length).toBeGreaterThan(20);
  });

  it('no brand or product names anywhere a user can read them (checklist A6)', () => {
    const BRANDS = [
      'Polaroid', 'Instax', 'SX-70', 'Spectra', 'Lomo', 'Holga', 'Diana', 'Kodak', 'Portra', 'Ektar', 'Tri-X', 'Fuji', 'Neopan', 'Ilford', 'HP5',
      'CineStill', 'Xerox', 'Riso', 'Game Boy', 'Nintendo', 'Sega', 'Commodore', 'Amiga', 'Spectrum', 'Windows', 'Mac', 'MS Paint', 'Photoshop',
      'Trinitron', 'Sony', 'Cyber-shot', 'Nikon', 'Coolpix', 'Canon', 'PowerShot', 'Casio', 'Exilim', 'Pentax', 'iPhone', 'Huawei', 'Galaxy',
      'HTC', 'Oppo', 'Super 8', 'Betacam', 'U-matic', 'JVC', 'Panasonic', 'VGA', 'EGA', 'CGA', 'Blender', 'Cycles', 'Octane', 'POV-Ray',
    ];
    const strings = new Set<string>([...MODE_GROUPS.map((g) => g.name), ...CAPTURE_MODES.flatMap((m) => [MODE_META[m].name, MODE_META[m].description])]);
    for (const { L } of all) for (const s of layoutStrings(L)) strings.add(s);
    const text = [...strings].join('\n');
    for (const b of BRANDS) expect(new RegExp(`\\b${b.replace(/[-]/g, '\\-')}\\b`).test(text), b).toBe(false);
  });

  it('undo labels name the look and the control ("Film: Grain"); sliders coalesce per control', () => {
    const c = captureFor('film');
    const L = cameraLayout(c, captureFinish(c, false), A, 'mood');
    const grain = L.primary.find((x) => x.id === 'film.grain')!;
    expect(undoLabel(L, grain, 0.7)).toBe('Film: Grain');
    expect(coalesceKey(grain)).toBe('scene:capture:film.grain');
    expect(undoLabel(L, L.typeRow!, 'tungsten')).toBe('Film: Tungsten');
    const flash = L.more.find((x) => x.id === 'film.flash')!;
    expect(undoLabel(L, flash, true)).toBe('Film: Flash on');
    const cam = captureFor('camera');
    const Lc = cameraLayout(cam, captureFinish(cam, false), A, 'mood');
    expect(undoLabel(Lc, Lc.typeRow!, 'compact')).toBe('Digital camera: 2000s digicam');
    for (const { name, L: l } of all) for (const x of controls(l)) expect(undoLabel(l, x, 1), name).toMatch(/^[^:]+: \S/);
  });
});

describe('shipped features: hidden tiles, chips and controls', () => {
  it('phase A: no screen modes, no toy camera, no framing chips', () => {
    expect(galleryGroups(A).map((g) => [g.name, g.modes])).toEqual([
      ['Cameras', ['camera', 'phone', 'film']],
      ['Copies and renders', ['scanner', 'clean']],
    ]);
    for (const { name, L } of layouts(A)) {
      expect(L.framingRow, name).toBeNull();
      for (const c of controls(L)) {
        if (c.feature) expect(A.has(c.feature), `${name} ${c.id}`).toBe(true);
        if (c.kind === 'chips' || c.kind === 'select') for (const o of c.options) if (o.feature) expect(A.has(o.feature), `${name} ${c.id}=${o.value}`).toBe(true);
      }
    }
  });

  it("today's three looks (before the capture stage ships): no type rows, three tiles, only the drawn controls", () => {
    expect(galleryGroups(TODAY).map((g) => g.modes)).toEqual([['camera'], ['scanner', 'clean']]);
    for (const mode of ['camera', 'scanner'] as const) {
      const c = captureFor(mode);
      const L = cameraLayout(c, captureFinish(c, false), TODAY, 'mood');
      expect(L.typeRow).toBeNull(); // a single type is no choice
      expect(L.typeName).toBe(mode === 'camera' ? 'Modern camera' : 'Colour scan');
    }
    // today's finish pass reads vignette and grain only (captureCaps.LEGACY_CONTROLS): no dead sliders, no New variation
    const ids = (mode: CaptureMode) => {
      const c = captureFor(mode);
      const L = cameraLayout(c, captureFinish(c, true), TODAY, 'mood', LEGACY);
      return { primary: L.primary.map((x) => x.id), more: L.more.map((x) => x.id), seeded: L.seeded, photographer: L.photographer };
    };
    expect(ids('camera')).toEqual({ primary: ['camera.vignette', 'camera.noise'], more: [], seeded: false, photographer: true });
    expect(ids('scanner')).toEqual({ primary: ['scanner.noise'], more: [], seeded: false, photographer: false });
    expect(ids('clean')).toEqual({ primary: ['clean.vignette', 'clean.grain'], more: [], seeded: false, photographer: false });
  });

  it('a stored look this build cannot draw: the summary says what is shown, no controls, the file is not changed', () => {
    const c = captureFor('phone');
    const L = cameraLayout(c, captureFinish(c, false), TODAY, 'mood');
    expect(L.modeShipped).toBe(false);
    expect(L.stored).toBe(c);
    expect(L.view.mode).toBe('camera');
    expect(L.primary).toEqual([]);
    expect(L.typeRow).toBeNull();
    expect(L.notes[0].kind).toBe('unshipped');
    expect(L.notes[0].text).toMatch(/Phone camera is not available.*Digital camera/);
    expect(visibleRows(L)).toBe(2); // the card and the table
  });

  it('a stored type this build cannot draw falls back inside its mode, with a note', () => {
    const c = captureFor('film', { film: { stock: 'toy' } });
    const L = cameraLayout(c, captureFinish(c, false), A, 'mood');
    expect(L.modeShipped).toBe(true);
    expect(L.view.film.stock).toBe('colour');
    expect(L.typeRow!.value).toBe('colour');
    expect(L.notes.find((n) => n.kind === 'unshipped')!.text).toBe('Toy camera is not available in this version yet: shown as Colour.');
  });

  it('cut features hide their controls: the Old photo border, the CRT showing 90s art', () => {
    const noBorder = new Set(ALL);
    noBorder.delete('antique.border');
    const a = captureFor('antique');
    expect(cameraLayout(a, captureFinish(a, false), ALL, 'mood').primary.map((x) => x.id)).toContain('antique.border');
    expect(cameraLayout(a, captureFinish(a, false), noBorder, 'mood').primary.map((x) => x.id)).not.toContain('antique.border');
    const noArt = new Set(ALL);
    noArt.delete('crt.content.retro');
    const t = captureFor('crt');
    expect(cameraLayout(t, captureFinish(t, false), ALL, 'mood').more.map((x) => x.id)).toContain('crt.content');
    expect(cameraLayout(t, captureFinish(t, false), noArt, 'mood').more.map((x) => x.id)).not.toContain('crt.content');
  });

  it('pickMode writes a shipped type and keeps the other blocks', () => {
    const c = captureFor('scanner', { film: { stock: 'toy', grain: 0.9 }, camera: { body: 'compact' } });
    expect(pickMode(c, 'film', A).film).toMatchObject({ stock: 'colour', grain: 0.9 });
    expect(pickMode(c, 'film', ALL).film.stock).toBe('toy');
    expect(pickMode(c, 'camera', TODAY).camera.body).toBe('dslr');
    expect(pickMode(c, 'camera', A).camera.body).toBe('compact');
    expect(pickMode(c, 'camera', A).scanner).toEqual(c.scanner);
  });

  it('every feature the UI can ask for is a phase feature (CAPTURE_PHASE)', () => {
    for (const { L } of layouts(ALL))
      for (const c of controls(L)) {
        if (c.feature) expect(CAPTURE_PHASE[c.feature]).toBeDefined();
        if (c.kind === 'chips' || c.kind === 'select') for (const o of c.options) if (o.feature) expect(CAPTURE_PHASE[o.feature]).toBeDefined();
      }
    for (const m of CAPTURE_MODES) expect(THUMB_FILES[m]).toMatch(/^[a-z]+\.webp$/);
  });
});

describe('notes on the gallery card', () => {
  it('the white-balance hint shows only when the choice is not "Keep my mood" [RV14]', () => {
    const c = captureFor('film');
    const f = captureFinish(c, false);
    expect(cameraLayout(c, f, A, 'mood').notes.filter((n) => n.kind === 'wb')).toEqual([]);
    const dev = cameraLayout(c, f, A, 'device').notes.find((n) => n.kind === 'wb')!;
    expect(dev.text).toBe('White balance: Like the real device');
    expect(dev.action).toMatchObject({ label: 'change in Mood', scrollToMood: true });
    expect(cameraLayout(c, f, A, 'manual').notes.find((n) => n.kind === 'wb')!.text).toBe('White balance: Set by hand');
  });

  it('the lighting note: the scanner brings its own lamp, cameras do not', () => {
    const s = captureFor('scanner');
    expect(cameraLayout(s, captureFinish(s, false), A, 'mood').notes.map((n) => n.kind)).toEqual(['lighting']);
    const c = captureFor('camera');
    expect(cameraLayout(c, captureFinish(c, false), A, 'mood').notes).toEqual([]);
    const r = captureFor('retro');
    const n = cameraLayout(r, captureFinish(r, false), ALL, 'mood').notes.find((x) => x.kind === 'lighting')!;
    expect(n.action!.label).toBe('Use my lights');
  });

  it('the Photographer toggle is offered for camera-like looks only; New variation for seeded looks', () => {
    const offered = (m: CaptureMode) => {
      const c = captureFor(m);
      return cameraLayout(c, captureFinish(c, false), ALL, 'mood').photographer;
    };
    expect(CAPTURE_MODES.filter(offered).sort()).toEqual(['camera', 'film', 'phone']);
    const s = captureFor('render');
    expect(cameraLayout(s, captureFinish(s, false), ALL, 'mood').seeded).toBe(false);
    const f = captureFor('film');
    expect(cameraLayout(f, captureFinish(f, false), ALL, 'mood').seeded).toBe(true);
  });
});

/** The ids of a mode's primary and More controls (every feature shipped, mood white balance, no table). */
function listsOf(mode: CaptureMode, over: DeepPartial<CaptureSettings> = {}) {
  const c = captureFor(mode, over);
  const L = cameraLayout(c, captureFinish(c, false), ALL, 'mood');
  return { L, primary: L.primary.map((x) => x.id), more: L.more.map((x) => x.id) };
}

describe('impact order: the controls that change the picture most come first', () => {
  it('Modern camera: Vignette, Noise, Depth of field, Glow; Focus then Lens in More', () => {
    const { primary, more } = listsOf('camera', { camera: { body: 'dslr' } });
    expect(primary).toEqual(['camera.vignette', 'camera.noise', 'camera.depthOfField', 'camera.glow']);
    expect(more).toEqual(['camera.focus', 'camera.lens']);
  });

  it('Focus is switched off, with the reason, while everything is sharp (the stored blur is 0), and on again above it', () => {
    const focusOf = (dof: number) => listsOf('camera', { camera: { body: 'dslr', depthOfField: dof } }).L.more.find((x) => x.id === 'camera.focus')!;
    expect(focusOf(0).disabled).toBe('Make Depth of field shallower first');
    expect(focusOf(0.3).disabled).toBeUndefined();
  });

  it('2000s digicam: Resolution, JPEG quality, Flash, Vignette; Noise and Lens character in More', () => {
    const { primary, more } = listsOf('camera', { camera: { body: 'compact' } });
    expect(primary).toEqual(['camera.megapixels', 'camera.jpeg', 'camera.flash', 'camera.vignette']);
    expect(more).toEqual(['camera.noise', 'camera.lens']);
  });

  it('Phone: Vignette, Low light, Processing, Flash', () => {
    expect(listsOf('phone').primary).toEqual(['phone.vignette', 'phone.lowLight', 'phone.processing', 'phone.flash']);
  });

  it('colour film: Fade, Vignette, Push, Grain amount; the rest in More', () => {
    const { primary, more } = listsOf('film', { film: { stock: 'colour' } });
    expect(primary).toEqual(['film.fade', 'film.vignette', 'film.push', 'film.grain']);
    expect(more).toEqual(['film.crossProcess', 'film.lightLeak', 'film.format', 'film.flash', 'film.halation', 'film.stamp']);
  });

  it('colour scan: the bed with its Lid under it, Sharpening, Noise; Dust and Depth blur in More', () => {
    const { primary, more } = listsOf('scanner', { scanner: { kind: 'colour' } });
    expect(primary).toEqual(['scanner.showBed', 'scanner.lid', 'scanner.sharpening', 'scanner.noise']);
    expect(more).toEqual(['scanner.dust', 'scanner.depthBlur']);
  });

  it('photocopy: Darkness, Copier, Generations, Specks and streaks', () => {
    expect(listsOf('scanner', { scanner: { kind: 'photocopy' } }).primary).toEqual(['scanner.toner', 'scanner.copier', 'scanner.generations', 'scanner.grit']);
  });

  it('the Lid is switched off, with the reason, while the scanner bed is hidden (colour scan and photocopy)', () => {
    for (const kind of ['colour', 'photocopy'] as const) {
      const lidOf = (showBed: boolean) => {
        const { L } = listsOf('scanner', { scanner: { kind, showBed } });
        return [...L.primary, ...L.more].find((x) => x.id === 'scanner.lid')!;
      };
      expect(lidOf(false).disabled, kind).toBe('Show the scanner bed first');
      expect(lidOf(true).disabled, kind).toBeUndefined();
    }
  });

  it('every layout keeps the budget of 4 primaries and 8 rows with the new order', () => {
    for (const { name, L } of layouts(ALL)) {
      expect(L.primary.length, name).toBeLessThanOrEqual(4);
      expect(visibleRows(L), name).toBeLessThanOrEqual(8);
    }
  });
});

describe('JPEG quality runs Blocky … Best (right = more quality, as the title says)', () => {
  const jpegOf = (jpeg: number) => {
    const ctl = listsOf('camera', { camera: { body: 'compact', jpeg } }).L.primary.find((x) => x.id === 'camera.jpeg')!;
    if (ctl.kind !== 'slider') throw new Error('JPEG quality is a slider');
    return ctl;
  };

  it('the left end is Blocky, the right end Best', () => {
    expect(jpegOf(0.5).ends).toEqual(['Blocky', 'Best']);
  });

  it('the thumb shows quality (1 - the stored blockiness) and writes the blockiness back', () => {
    expect(jpegOf(0.8).value).toBeCloseTo(0.2, 5);
    expect(jpegOf(0.1).value).toBeCloseTo(0.9, 5);
    expect(jpegOf(0.5).patch(0.25)).toEqual({ camera: { jpeg: 0.75 } });
    expect(jpegOf(0.5).patch(1)).toEqual({ camera: { jpeg: 0 } });
  });

  it('the readout names the quality: best on the right, blocky on the left', () => {
    const f = jpegOf(0.5).format;
    expect([f(1), f(0.7), f(0.4), f(0)]).toEqual(['best', 'good', 'low', 'blocky']);
  });
});

describe('Depth of field and Colour sensitivity read like their titles (right = more, the value is mirrored)', () => {
  const slider = (ctl: CapControl | undefined) => {
    if (!ctl || ctl.kind !== 'slider') throw new Error('not a slider');
    return ctl;
  };

  it('Depth of field runs Shallow … All sharp in the camera and the render; the thumb shows 1 - the stored blur', () => {
    const cam = (blur: number) => slider(listsOf('camera', { camera: { body: 'dslr', depthOfField: blur } }).L.primary.find((x) => x.id === 'camera.depthOfField'));
    expect(cam(0.3).ends).toEqual(['Shallow', 'All sharp']);
    expect(cam(0).value).toBe(1); // no blur = everything in focus = the right end
    expect(cam(1).value).toBe(0);
    expect(cam(0.3).value).toBeCloseTo(0.7, 5);
    expect(cam(0.3).patch(1)).toEqual({ camera: { depthOfField: 0 } });
    expect(cam(0.3).patch(0.25)).toEqual({ camera: { depthOfField: 0.75 } });
    const ren = slider(listsOf('render', { render: { variant: 'studio', depthOfField: 0.4 } }).L.more.find((x) => x.id === 'render.depthOfField'));
    expect(ren.ends).toEqual(['Shallow', 'All sharp']);
    expect(ren.value).toBeCloseTo(0.6, 5);
    expect(ren.patch(0.9)).toEqual({ render: { depthOfField: 0.1 } });
  });

  it('Colour sensitivity (tintype) runs Blue only … Full colour; the thumb shows 1 - the stored authenticity', () => {
    const tin = (sensitivity: number) => slider(listsOf('antique', { antique: { process: 'tintype', sensitivity } }).L.more.find((x) => x.id === 'antique.sensitivity'));
    expect(tin(1).ends).toEqual(['Blue only', 'Full colour']);
    expect(tin(1).value).toBe(0); // authentic = blue only = the left end
    expect(tin(0).value).toBe(1);
    expect(tin(0.25).value).toBeCloseTo(0.75, 5);
    expect(tin(1).patch(1)).toEqual({ antique: { sensitivity: 0 } });
    expect(tin(1).patch(0.4)).toEqual({ antique: { sensitivity: 0.6 } });
  });

  it('no other capture slider is mirrored: the value is the stored amount (JPEG quality is the third; the fourth, Evenness, is in the Lights section)', () => {
    const mirrored = new Set(['camera.jpeg', 'camera.depthOfField', 'render.depthOfField', 'antique.sensitivity']);
    for (const { name, L } of layouts(ALL))
      for (const c of controls(L)) {
        if (c.kind !== 'slider' || mirrored.has(c.id)) continue;
        const [block, field] = c.id.split('.') as [keyof CaptureSettings, string];
        expect(c.value, `${name} ${c.id}`).toBe((L.view[block] as unknown as Record<string, number>)[field]);
      }
  });
});

describe('every capture slider names its knob (UI-97/98)', () => {
  it('has a key of THUMB_FX for every slider of every look', () => {
    let seen = 0;
    for (const { name, L } of layouts(ALL))
      for (const c of controls(L))
        if (c.kind === 'slider') {
          seen++;
          expect(c.fx, `${name} ${c.id}`).toBeDefined();
          expect(Object.keys(THUMB_FX), `${name} ${c.id}`).toContain(c.fx);
        }
    expect(seen).toBeGreaterThan(300);
  });

  it('the table names only sliders that exist, and the same meaning looks the same (Vignette, Noise, Glow)', () => {
    const ids = new Set<string>();
    for (const { L } of layouts(ALL)) for (const c of controls(L)) if (c.kind === 'slider') ids.add(c.id);
    for (const id of Object.keys(CAPTURE_FX)) expect(ids, `CAPTURE_FX has ${id}, which no look shows`).toContain(id);
    for (const id of ids) expect(Object.keys(CAPTURE_FX), `${id} has no knob`).toContain(id);
    for (const id of ids) if (id.endsWith('.vignette')) expect(CAPTURE_FX[id as keyof typeof CAPTURE_FX]).toBe('vignette');
  });
});

describe('Vignette and number style', () => {
  it('every Vignette slider runs None … Dark corners, in every mode', () => {
    let seen = 0;
    for (const { name, L } of layouts(ALL))
      for (const c of controls(L))
        if (c.id.endsWith('.vignette') && c.kind === 'slider') {
          seen++;
          expect(c.ends, `${name} ${c.id}`).toEqual(['None', 'Dark corners']);
        }
    expect(seen).toBeGreaterThan(0);
  });

  it('percent readouts have no space before the sign (40%)', () => {
    for (const { name, L } of layouts(ALL))
      for (const c of controls(L))
        if (c.kind === 'slider') expect(c.format(0.4), `${name} ${c.id}`).not.toMatch(/\d\s%/);
  });
});

describe('VHS stamp rows (RND-095/096)', () => {
  it('Stamp corner (4 choices) and Stamp size (0.5..2) are declared in the More list', () => {
    const L = cameraLayout(captureFor('vhs'), captureFinish(captureFor('vhs'), false), ALL, 'mood');
    const corner = L.more.find((x) => x.id === 'vhs.stampCorner');
    const size = L.more.find((x) => x.id === 'vhs.stampScale');
    expect(corner && corner.kind === 'chips' && corner.options.map((o) => o.value)).toEqual(['bottom-right', 'bottom-left', 'top-right', 'top-left']);
    expect(size && size.kind === 'slider' && [size.min, size.max, size.value]).toEqual([0.5, 2, 1]);
  });
});
