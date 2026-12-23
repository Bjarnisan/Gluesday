/** Draws the aged card: the maps go to the GPU once, after that a year is one quick frame. */
import { watchGpu, releaseGpu } from '../gpu/loss';
import { FRAG, VERT } from './shader';
import { mulberry32 } from '../util/random';
import { INKS, MATERIALS, STORY_IDS, YEARS_MAX, captionAt, glitterShed, seeded, yearsLabel } from './model';
import type { Faller, Prepared, StoryMaps } from './maps';

/** How long a piece takes to fall, in years (so that the slider shows it happening). */
export const FALL_YEARS = 1.4;

/** The picture around the card, as parts of the card's size: the loose pieces end up in the strip below it. */
export const FRAME = { side: 0.09, top: 0.06, bottom: 0.21 };

export const frameSize = (W: number, H: number) => ({ w: W * (1 + 2 * FRAME.side), h: H * (1 + FRAME.top + FRAME.bottom) });

export interface View {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  /** Waits (the first time only) for the graphics card to get the program ready, without freezing the window. */
  ready(): Promise<void>;
  show(card: Prepared, maps: StoryMaps): void;
  draw(years: number): void;
  dispose(): void;
}

const NAMES = ['u_c', 'u_a', 'u_m', 'u_k', 'u_c2', 'u_a2', 'u_m2', 'u_k2', 'u_b', 'u_s', 'u_s2'];

/** The program starts to be built at once, so it can be made while the card is still being drawn. */
/** Where the paper of a card with a shape begins, seen from above at `across` of its width (px from that spot of the rectangle); the nearest place that has some. */
export function paperAt(card: { data: Uint8ClampedArray; width: number; height: number }, across: number): [number, number] {
  const { data, width: W, height: H } = card, x0 = Math.round(across * W), deep = Math.round(0.1 * H);
  const solid = (x: number, y: number): boolean => data[4 * (y * W + x) + 3] > 127;
  for (let step = 0; step < W; step += 4) for (const x of [x0 - step, x0 + step]) {
    if (x < 0 || x >= W) continue;
    for (let y = 0; y + deep < H; y += 2) if (solid(x, y) && solid(x, y + deep) && solid(x, y + (deep >> 1))) return [x - x0, y];
  }
  return [0, 0];
}

export function createView(canvas: OffscreenCanvas | HTMLCanvasElement): View {
  watchGpu(canvas);
  const got = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
  if (!got) throw new Error('This browser cannot draw the view (no WebGL2).');
  const gl = got as WebGL2RenderingContext;
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  const fragment = shader(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, fragment);
  gl.linkProgram(prog);
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
  const u = (n: string) => gl.getUniformLocation(prog, n);

  // of the card that is shown
  let W = 1, H = 1, pxmm = 1;
  const noise = gl.createTexture()!;
  let textures: WebGLTexture[] = [];
  const makeTextures = () => NAMES.map((name, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    // colours are smoothed, numbers (which piece, which material) never
    const smooth = name === 'u_c' || name === 'u_c2' || name === 'u_a' || name === 'u_a2' || name === 'u_s' || name === 'u_s2';
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u(name), unit);
    return t;
  });
  const upload = (unit: number, data: Uint8Array | Uint8ClampedArray) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  };

  /** A seeded table of random numbers for the grain and the spots. */
  const scatter = (seed: number) => {
    const data = new Uint8Array(256 * 256 * 4);
    const next = mulberry32(seed);
    for (let i = 0; i < 256 * 256; i++) (data[i * 4] = next() * 256), (data[i * 4 + 1] = next() * 256), (data[i * 4 + 3] = 255);
    gl.activeTexture(gl.TEXTURE0 + NAMES.length);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  };

  /** Once the program is there. */
  let set = false;
  let asked: [Prepared, StoryMaps] | null = null;
  const setUp = () => {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`time view program: ${gl.getProgramInfoLog(prog)} ${gl.getShaderInfoLog(fragment)}`);
    gl.useProgram(prog);
    const a = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    textures = makeTextures();
    gl.uniform1i(u('u_noise'), NAMES.length);
    gl.uniform4fv(u('u_mat'), MATERIALS.flatMap((m) => [m.fade, m.yellow, m.amount, m.wear]));
    gl.uniform4fv(u('u_ink'), INKS.flatMap((m) => [m.fade, m.r, m.g, m.b]));
    gl.uniform1fv(u('u_inkWear'), INKS.map((m) => m.wear));
    set = true;
  };

  let maps: StoryMaps | null = null;

  const quad = (x0: number, y0: number, x1: number, y1: number) => {
    gl.uniform4f(u('u_quad'), x0, y0, x1, y1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  const self: View = {
    canvas,
    async ready() {
      if (set) return;
      if (parallel) while (!gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR) && !gl.isContextLost()) await new Promise((r) => setTimeout(r, 60));
      if (set) return;
      setUp();
      if (asked) self.show(...asked);
    },
    show(card, next) {
      if (!set) return void (asked = [card, next]);
      ({ W, H, pxmm } = card);
      if (Math.max(W, H) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error('The card is too large for this graphics card.');
      gl.uniform2f(u('u_card'), W, H);
      gl.uniform1f(u('u_pxmm'), pxmm);
      gl.uniform3f(u('u_glint'), ...card.glint);
      maps = next;
      const { top, under, story } = next;
      [top.c.data, top.a, top.m, top.k, under.c.data, under.a, under.m, under.k, next.b].forEach((d, i) => upload(i, d));
      [top.s, under.s].forEach((d, i) => {
        if (d) return upload(9 + i, d);
        // no cocoa: one white pixel says so
        gl.activeTexture(gl.TEXTURE0 + 9 + i);
        gl.bindTexture(gl.TEXTURE_2D, textures[9 + i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      });
      scatter(Math.floor(seeded(card.project.id, story.id) * 1e9));
      gl.uniform1i(u('u_story'), STORY_IDS.indexOf(story.id));
      for (const [name, v] of [['u_light', story.light], ['u_warmth', story.warmth], ['u_dust', story.dust], ['u_fox', story.foxing], ['u_wear', story.wear], ['u_oil', story.oil], ['u_coffee', story.coffeeAt], ['u_folds', story.folds ? 1 : 0]] as const) gl.uniform1f(u(name), v);
      const shaped = !!card.project.background.shape, hold: [number, number] = shaped ? paperAt(top.c, story.id === 'shoebox' ? 0.82 : 0.5) : [0, 0];
      gl.uniform1i(u('u_shaped'), shaped ? 1 : 0);
      gl.uniform2f(u('u_hold'), ...hold);
      gl.uniform4fv(u('u_fall'), next.fall);
      gl.uniform1f(u('u_shed'), glitterShed(card.glitterSkill));
    },
    draw(years) {
      if (!maps) return;
      const cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
      gl.viewport(0, 0, cw, ch);
      const size = frameSize(W, H);
      const scale = Math.max(size.w / cw, size.h / ch); // card px per output px
      const vx = W / 2 - (cw * scale) / 2, vy = -H * FRAME.top - (ch * scale - size.h) / 2;
      gl.uniform2f(u('u_out'), cw, ch);
      gl.uniform3f(u('u_view'), vx, vy, scale);
      gl.uniform1f(u('u_t'), Math.max(0, Math.min(YEARS_MAX, years)));
      gl.disable(gl.BLEND);
      gl.uniform1i(u('u_mode'), 0);
      quad(0, 0, cw, ch);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const moving = maps.fallers.filter((f) => years > 0 && years >= f.at);
      // pieces still lying low first, so one that is falling passes over them
      for (const f of moving.sort((a, b) => b.at - a.at).reverse()) {
        const k = Math.min(1, (years - f.at) / FALL_YEARS);
        const e = f.falls ? k * k * (3 - 2 * k) : 1 - (1 - k) * (1 - k);
        const lift = f.falls ? Math.sin(Math.PI * k) * 7 : 0;
        const turn = f.turn * e;
        gl.uniform1i(u('u_id'), f.id);
        gl.uniform4f(u('u_own'), ...f.own);
        gl.uniform4f(u('u_pose'), f.cx, f.cy, f.dx * e, f.dy * e);
        gl.uniform2f(u('u_turn'), turn, lift);
        const box = boundsOf(f, e, turn, (lift + 6) * pxmm);
        const out = [(box[0] - vx) / scale, (box[1] - vy) / scale, (box[2] - vx) / scale, (box[3] - vy) / scale] as const;
        for (const mode of [2, 1]) {
          gl.uniform1i(u('u_mode'), mode);
          quad(...out);
        }
      }
      gl.uniform1i(u('u_mode'), 3);
      quad(0, 0, cw, ch);
    },
    dispose() {
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteTexture(noise);
      gl.deleteProgram(prog);
      gl.deleteBuffer(buf);
      releaseGpu(canvas);
    },
  };
  return self;
}

/** The card-px box a piece covers on its way, with room for its shadow. */
function boundsOf(f: Faller, e: number, turn: number, pad: number): [number, number, number, number] {
  const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
  const rx = f.rx * c + f.ry * s + pad, ry = f.rx * s + f.ry * c + pad;
  const x = f.cx + f.dx * e, y = f.cy + f.dy * e;
  return [x - rx, y - ry, x + rx, y + ry];
}

/** A paper label with the year and what is happening, for the film. */
export function drawLabel(g: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, w: number, h: number, maps: StoryMaps, years: number) {
  const s = Math.min(w, h) / 960;
  const text = captionAt(maps.story, maps.captions, years);
  g.save();
  g.textAlign = 'center';
  g.fillStyle = 'rgba(243,236,219,0.95)';
  g.shadowColor = 'rgba(20,10,0,0.35)';
  g.shadowBlur = 10 * s;
  g.shadowOffsetY = 4 * s;
  g.beginPath();
  g.roundRect(w / 2 - 250 * s, h - 118 * s, 500 * s, 104 * s, 10 * s);
  g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = '#2c2723';
  g.font = `700 ${54 * s}px "Caveat", cursive`;
  g.fillText(yearsLabel(years), w / 2, h - 66 * s, 470 * s);
  g.fillStyle = '#8c3a2b';
  g.font = `${30 * s}px "Caveat", cursive`;
  g.fillText(text, w / 2, h - 28 * s, 470 * s);
  g.restore();
}
