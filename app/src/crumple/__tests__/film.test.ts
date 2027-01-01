import { beforeAll, describe, expect, it } from 'vitest';
import { flutter, planOff, whenOff } from '../show/bits';
import { EYE_MM } from '../edge';
import { makeSheet } from '../sim';
import { ballRadius, EYE, eyeOver, MOST_POINTS, runStory, stepFor, THROW_MM, type Marks, type StoryFrame } from '../story';
import { temperOf, wavesOf } from '../temper';
import { aim, bodyOf, fly, G, qAxis, qMat, type V3 } from '../throw';

const range = (p: Float32Array, a: number): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = a; i < p.length; i += 3) (lo = Math.min(lo, p[i])), (hi = Math.max(hi, p[i]));
  return [lo, hi];
};

describe('the throw', () => {
  /** A ball of 30 mm with ten flat sides, not all as far out. */
  const round = (k: number, n: number): V3 => {
    const z = 1 - (2 * k + 1) / n, r = Math.sqrt(1 - z * z), a = k * 2.399963;
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  const lump = Float32Array.from(Array.from({ length: 600 }, (_, k) => {
    const d = round(k, 600);
    const far = Math.min(31, ...Array.from({ length: 10 }, (_, i) => (24 + (i % 3) * 2) / Math.max(0.1, round(i, 10).reduce((s, v, e) => s + v * d[e], 0))));
    return d.map((v) => v * far);
  }).flat());
  const { body } = bodyOf(lump);
  const from: V3 = [-88, -44, 112];
  const flight = fly(body, from, aim(from, [70, 15], 29, 0.32), [2, 9, 1]);

  it('flies in an arc under gravity and comes down where and when it was aimed', () => {
    expect(flight.hits[0].t).toBeGreaterThan(0.28);
    expect(flight.hits[0].t).toBeLessThan(0.36);
    const p = flight.poses[Math.round(flight.hits[0].t * 60)].p;
    expect(Math.hypot(p[0] - 70, p[1] - 15)).toBeLessThan(16);
    // (free fall: three heights 1/60 s apart)
    const z = [4, 5, 6].map((i) => flight.poses[i].p[2]);
    expect((z[0] - 2 * z[1] + z[2]) * 3600).toBeCloseTo(-G, -3);
  });
  it('keeps a fifth to a third of its height in a bounce, less each time, and lies still on the desk', () => {
    const top = (a: number, b: number) => Math.max(...flight.poses.filter((_, i) => i / 60 >= a && i / 60 <= b).map((q) => q.p[2])) - 27;
    const share = top(flight.hits[0].t, flight.hits[1].t) / top(0, flight.hits[0].t);
    expect(share).toBeGreaterThan(0.08);
    expect(share).toBeLessThan(0.38);
    expect(flight.hits[1].speed).toBeLessThan(flight.hits[0].speed * 0.8);
    expect(flight.seconds).toBeLessThan(2.2);
    const m = qMat(flight.poses.at(-1)!.q), end = flight.poses.at(-1)!.p[2];
    let low = Infinity;
    for (let i = 0; i < body.pts.length; i += 3) low = Math.min(low, m[6] * body.pts[i] + m[7] * body.pts[i + 1] + m[8] * body.pts[i + 2] + end);
    expect(Math.abs(low)).toBeLessThan(1);
  });
});

/** The whole film of one card, played once: every picture of it, what it told on its way, and the card it ends as. The tests only look at it. */
interface Played { frames: StoryFrame[]; news: string[]; marks: Marks; mat: Float32Array; ball: number; end: ReturnType<typeof runStory> }
let played: Played | undefined;
function film(): Played {
  if (played) return played;
  const p = { frames: [], news: [], ball: 0 } as unknown as Played;
  p.end = runStory({ w: 60, h: 84, seed: 5, solid: () => 0 }, (f) => p.frames.push(f), { pressed: (_s, _p, done) => (p.news.push(done ? 'ball' : 'press'), done && (p.ball = p.frames.at(-1)!.time)), marks: (m) => (p.marks = m), sheet: (s) => (p.mat = s.mat) });
  return (played = p);
}

describe('the film', () => {
  let frames: StoryFrame[], news: string[], marks: Marks, mat: Float32Array, ball = 0;
  const [w, h] = [60, 84], big = Math.sqrt((w * h) / (127 * 177.8));
  beforeAll(() => {
    ({ frames, news, marks, mat, ball } = film());
  });
  const size = (f: StoryFrame) => range(f.pos, 0)[1] - range(f.pos, 0)[0];
  const at = (t: number) => frames.reduce((p, q) => (Math.abs(q.time - t) < Math.abs(p.time - t) ? q : p));

  it('never goes back in time, has no gap, and is about as long as it was', () => {
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].time).toBeGreaterThanOrEqual(frames[i - 1].time);
      expect(frames[i].time - frames[i - 1].time).toBeLessThan(0.05);
    }
    expect(frames.at(-1)!.time).toBeGreaterThan(10);
    expect(frames.at(-1)!.time).toBeLessThan(14);
  });
  it('no point of the paper jumps from one picture to the next', () => {
    let most = 0;
    for (let i = 1; i < frames.length; i++) {
      const dt = Math.max(1 / 60, frames[i].time - frames[i - 1].time);
      for (let k = 0; k < frames[i].pos.length; k += 3) most = Math.max(most, Math.hypot(frames[i].pos[k] - frames[i - 1].pos[k], frames[i].pos[k + 1] - frames[i - 1].pos[k + 1], frames[i].pos[k + 2] - frames[i - 1].pos[k + 2]) / dt);
    }
    expect(most).toBeLessThan(3000); // (mm/s; the ball itself flies at about 1500)
  });
  it('is pressed four times by two hands, and springs back a little after each', () => {
    expect(news).toEqual(['press', 'press', 'press', 'ball']);
    for (const t of marks.presses.slice(0, 2)) expect(size(at(t))).toBeGreaterThan(Math.min(...frames.filter((f) => f.time > t - 0.35 && f.time < t).map(size)));
    for (const f of frames.filter((q) => q.time > 0.5 && q.time < ball)) expect(f.hands.map((q) => q.on)).toEqual([1, 1]);
  });
  it('the ball lands in view and grows a little where it lies, before a hand takes it', () => {
    const lies = frames.filter((f) => f.time >= marks.still && f.time < marks.taken);
    for (const f of lies) {
      expect(range(f.pos, 0)[1]).toBeLessThan(THROW_MM.x * big * 1.02);
      expect(range(f.pos, 2)[0]).toBeGreaterThan(-1.5);
    }
    const area = (f: StoryFrame) => size(f) * (range(f.pos, 1)[1] - range(f.pos, 1)[0]);
    expect(area(lies.at(-1)!)).toBeGreaterThan(area(at(ball)) * 1.03);
    // (and it can be seen opening while it lies: that is what the moment is for)
    expect(area(lies.at(-1)!)).toBeGreaterThan(area(lies[0]) * 1.2);
    const c = [0, 1].map((k) => range(lies.at(-1)!.pos, k).reduce((a, b) => a + b) / 2);
    expect(Math.hypot(at(marks.taken + 0.15).hands[1].x - c[0], at(marks.taken + 0.15).hands[1].y - c[1])).toBeLessThan(ballRadius(w, h) * 4 + 60);
  });
  it('stays in view on its whole way through the air, seen from the eye above the desk', () => {
    expect(EYE).toBe(EYE_MM);
    let far = 0;
    for (const { pos } of frames.filter((f) => f.phase === 'throw' && f.time > marks.release)) {
      for (let i = 0; i < pos.length; i += 3) far = Math.max(far, Math.abs(pos[i]) / (1 - pos[i + 2] / EYE) / THROW_MM.x, Math.abs(pos[i + 1]) / (1 - pos[i + 2] / EYE) / THROW_MM.y);
    }
    expect(far / big).toBeLessThan(1.02);
  });
  it('a card four times as large stays in view as well, in the air and where it comes to rest', () => {
    const [W, H] = [297, 420], k = Math.sqrt((W * H) / (127 * 177.8)), eye = eyeOver(W, H);
    let far = 0, thrown = 0;
    const enough = new Error('enough');
    try {
      runStory({ w: W, h: H, seed: 5, solid: () => 0 }, ({ phase, pos }) => {
        if (phase === 'fetch') throw enough;
        if (phase !== 'throw' && phase !== 'lie') return;
        thrown++;
        for (let i = 0; i < pos.length; i += 3) far = Math.max(far, Math.abs(pos[i]) / (1 - pos[i + 2] / eye) / THROW_MM.x / k, Math.abs(pos[i + 1]) / (1 - pos[i + 2] / eye) / THROW_MM.y / k);
      });
    } catch (e) {
      if (e !== enough) throw e;
    }
    expect(thrown).toBeGreaterThan(30);
    expect(far).toBeLessThan(1.05);
  });
  it('opens with its creases: it is never as flat as a new sheet', () => {
    const mean = (z: ArrayLike<number>) => Array.from(z).reduce((s, v) => s + v, 0) / z.length;
    const high = (p: Float32Array) => p.filter((_, i) => i % 3 === 2);
    // Under the hands it is held against what the creases alone hold up at the end. The broad waves of the finished sheet come only when the hands
    // let go (they press them flat before), so what those lift is taken off, by least squares; else a wavy sheet would fail for being wavy.
    const end = high(frames.at(-1)!.pos), wave = wavesOf(temperOf(5, w, h), 5, mat), [e, v] = [mean(end), mean(wave)];
    const through = mean(end.map((z, i) => (z - e) * (wave[i] - v))) / mean(wave.map((q) => (q - v) ** 2));
    const flattest = Math.min(...frames.filter((f) => f.phase === 'open').map((f) => mean(high(f.pos))));
    // (how high they hold it up is measured on twelve cards: creases.test.ts)
    expect(flattest).toBeGreaterThan((e - through * v) * 0.4);
    expect(flattest).toBeGreaterThan(0.6); // (mm, whatever it ends as)
  });
});

describe('when nobody is looking', () => {
  const [w, h] = [60, 84];
  const steep = (z: Float32Array) => Math.sqrt(z.reduce((s, v) => s + v * v, 0) / z.length);
  it('shows nothing more, throws nothing, and ends in the same kind of card', () => {
    let shown = 0, thrown = 0, skip = false;
    const whole = film().end;
    const r = runStory({ w, h, seed: 5, solid: () => 0 }, (f) => { shown++; if (f.time > 1) skip = true; }, { marks: () => thrown++ }, () => skip);
    expect(thrown).toBe(0);
    expect(shown).toBeLessThan(70);
    expect(r.z.length).toBe(whole.z.length);
    expect(r.z.every(Number.isFinite)).toBe(true);
    expect(r.off.every(Number.isFinite)).toBe(true);
    expect(steep(r.z) / steep(whole.z)).toBeGreaterThan(0.5);
    expect(steep(r.z) / steep(whole.z)).toBeLessThan(1.6);
    const sharp = (p: Float32Array) => p.filter((v) => Math.abs(v) > 1).length;
    expect(sharp(r.peak) / sharp(whole.peak)).toBeGreaterThan(0.75);
    expect(sharp(r.peak) / sharp(whole.peak)).toBeLessThan(1.33);
    // (the ball is the very same: hurried through, it had no fold in its middle)
    expect(r.peak).toEqual(whole.peak);
  });
});

describe('how fine the folds are', () => {
  it('thin paper takes many small ones, a thick board few and wide; an A4 sheet larger ones than a card', () => {
    const size = (mm: number, w = 127, h = 177.8) => stepFor(w, h, mm, MOST_POINTS.unseen);
    expect(size(0.3)).toBeCloseTo(2.95, 2);
    expect(size(0.03)).toBeLessThan(0.55 * size(0.3));
    expect(size(1.8)).toBeGreaterThan(1.2 * size(0.3));
    expect(size(0.1, 210, 297)).toBeGreaterThan(size(0.1));
    // (and never more points than the film can keep up with)
    for (const points of Object.values(MOST_POINTS)) expect(makeSheet(420, 594, stepFor(420, 594, 0.03, points)).mat.length / 2).toBeLessThan(1.03 * points);
  });
});

describe('what comes off', () => {
  const fate = (is: string, extra = {}) => ({ is, ...extra });
  it('goes with the press that tore it off, and a piece on another one with that one', () => {
    const p = [
      new Map([['a', fate('falls')], ['b', fate('stays')], ['c', fate('stays')], ['d', fate('stays')]]),
      new Map([['a', fate('falls')], ['b', fate('falls')], ['c', fate('goes along', { with: 'b' })], ['d', fate('hangs')]]),
    ];
    expect([...whenOff(p)]).toEqual([['a', 0], ['b', 1], ['c', 1]]);
  });
  it('drops out of the hands after its press, or is shaken off by a bounce; never before now', () => {
    const off = new Map<string, number>(Array.from({ length: 40 }, (_, i) => [`p${i}`, i % 4] as const));
    const when = planOff(off, [1.3, 2.4, 3.3, 4.2], [4.9, 5.1], 2.7, 3);
    for (const [key, t] of when) {
      expect(t).toBeGreaterThanOrEqual(2.4);
      expect(t).toBeLessThan(5.2);
      if (off.get(key) === 3) expect(t).toBeGreaterThanOrEqual(4.9);
    }
  });
  it('leaves where it was stuck, sinks slower than a stone, and ends flat at its place', () => {
    const f = flutter(1, [0, 0, 60], [0.6, 0, 0.8], [90, -40], 0.7, 300, 8, 4);
    expect(f.air).toBeGreaterThan(Math.sqrt((2 * 60) / G) * 1.3);
    const a = f.at(0), z = f.at(f.all);
    expect(a.at[0]).toBeCloseTo(0);
    expect(a.at[2]).toBeCloseTo(60, 0);
    expect([a.m[2], a.m[5], a.m[8]].map((v) => +v.toFixed(3))).toEqual([0.6, 0, 0.8]);
    expect(z.at.map((v) => Math.round(v))).toEqual([90, -40, 0]);
    qMat(qAxis([0, 0, 1], -0.7)).forEach((v, i) => expect(z.m[i]).toBeCloseTo(v, 3));
  });
});
