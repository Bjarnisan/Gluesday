/**
 * Drawing a part of a picture into the picture itself (Renderer.patchScene): everything is drawn as for the whole of it, the same corners,
 * the same numbers in every shader, and the chip leaves out what lies outside the part (scissor). So each pixel comes out as in the whole
 * drawing. (In a small frame of its own a place on a thing has another last bit, and where a shader goes by a limit a dot is different.)
 */
type Box = [number, number, number, number];

/** What is left of `box` without `holes`, in boxes that do not overlap. */
export function besides(box: Box, holes: readonly Box[]): Box[] {
  let left: Box[] = [box];
  for (const [a, b, c, d] of holes)
    left = left.flatMap(([x0, y0, x1, y1]): Box[] => {
      const l = Math.max(x0, a), t = Math.max(y0, b), r = Math.min(x1, c), u = Math.min(y1, d);
      if (r <= l || u <= t) return [[x0, y0, x1, y1]];
      return ([[x0, y0, x1, t], [x0, u, x1, y1], [x0, t, l, u], [r, t, x1, u]] as Box[]).filter((q) => q[2] > q[0] && q[3] > q[1]);
    });
  return left;
}

/**
 * Runs `draw` so that nothing outside `box` changes in targets of `w` x `h` px (those of the picture; told by the viewport that is set for
 * them). Smaller targets on the way (how tape drapes, a corner that is kept) are drawn as ever. The passes switch their own scissor on and
 * off as if this were not there: the two are put together here.
 */
export function throughWindow<T>(gl: WebGL2RenderingContext, box: Box, w: number, h: number, draw: () => T): T {
  const own = ['enable', 'disable', 'isEnabled', 'scissor', 'viewport'] as const;
  const had = own.map((k) => (Object.prototype.hasOwnProperty.call(gl, k) ? gl[k] : null));
  const [enable, disable, isEnabled, scissor, viewport] = own.map((k) => (gl[k] as (...a: never[]) => unknown).bind(gl)) as unknown as [
    WebGL2RenderingContext['enable'], WebGL2RenderingContext['disable'], WebGL2RenderingContext['isEnabled'], WebGL2RenderingContext['scissor'], WebGL2RenderingContext['viewport'],
  ];
  let on = false, theirs: Box = [0, 0, w, h], here = false;
  const set = () => {
    if (!here && !on) return disable(gl.SCISSOR_TEST);
    const q = here && on ? [Math.max(box[0], theirs[0]), Math.max(box[1], theirs[1]), Math.min(box[2], theirs[2]), Math.min(box[3], theirs[3])] : here ? box : theirs;
    enable(gl.SCISSOR_TEST);
    scissor(q[0], q[1], Math.max(0, q[2] - q[0]), Math.max(0, q[3] - q[1]));
  };
  const as: Pick<WebGL2RenderingContext, (typeof own)[number]> = {
    enable: (c) => (c === gl.SCISSOR_TEST ? ((on = true), set()) : enable(c)),
    disable: (c) => (c === gl.SCISSOR_TEST ? ((on = false), set()) : disable(c)),
    isEnabled: (c) => (c === gl.SCISSOR_TEST ? on : isEnabled(c)),
    scissor: (x, y, sw, sh) => ((theirs = [x, y, x + sw, y + sh]), set()),
    viewport: (x, y, vw, vh) => {
      viewport(x, y, vw, vh);
      here = x === 0 && y === 0 && vw === w && vh === h;
      set();
    },
  };
  Object.assign(gl, as);
  try {
    gl.viewport(0, 0, w, h);
    return draw();
  } finally {
    own.forEach((k, i) => (had[i] ? Object.assign(gl, { [k]: had[i] }) : Reflect.deleteProperty(gl, k)));
    disable(gl.SCISSOR_TEST);
  }
}
