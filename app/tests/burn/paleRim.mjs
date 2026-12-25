/**
 * The picture check for burnt holes: a pixel at the rim of char that is lighter than the char beside it and than what is seen
 * beyond it, across the rim (a pale line round a hole). Runs in the page (self-contained: handed to page.evaluate).
 *
 * Char: dark (luma < 60), within 8 px of the scorch's deep brown. Pale: char one or two steps one way, and both 20 lighter than
 * that char and 20 lighter than the lightest of 2..12 steps the other way; looked for in four directions. The cutting mat's green
 * and its rule lines seen through a hole are left out. `crop`: [x0, y0, x1, y1] of the picture to look in (the app's own bars
 * lie outside it).
 *
 * Returns the number of pale pixels and the sizes of the runs they make (8-connected), longest first.
 */
export async function paleRim(b64, crop) {
  const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
  const W = img.width, H = img.height, cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, W, H).data, n = W * H;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), L = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    R[i] = px[4 * i];
    G[i] = px[4 * i + 1];
    B[i] = px[4 * i + 2];
    L[i] = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i];
  }
  // (scorch: a deep brown; wood is paler, g near r; a red card has next to no green)
  let near = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    near[i] = R[i] - B[i] > 0.55 * R[i] && G[i] < 0.72 * R[i] && G[i] > B[i] + 10 && G[i] > 0.3 * R[i] && L[i] > 40 && L[i] < 200 ? 1 : 0;
  for (let k = 0; k < 8; k++) {
    const m = near.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (near[i]) continue;
        // (a square grows by one each way: rows, then columns of the grown rows)
        if ((y > 0 && near[i - W]) || (y < H - 1 && near[i + W])) m[i] = 1;
      }
    const m2 = m.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if ((x > 0 && m[i - 1]) || (x < W - 1 && m[i + 1])) m2[i] = 1;
      }
    near = m2;
  }
  const D = new Uint8Array(n);
  for (let i = 0; i < n; i++) D[i] = L[i] < 60 && near[i] ? 1 : 0;
  const bad = new Uint8Array(n);
  // A brown slope on the page behind, cut off by the black rim of the hole in front, is lightest right at that rim: not a
  // pale line. A slope goes on falling, a little at each step, in scorch brown; a pale line ends in a step to what lies beyond.
  const slope = (i, step) => {
    for (let k = 1; k <= 5; k++) {
      const j = i + k * step, drop = L[j - step] - L[j];
      if (!(R[j] - B[j] > 0.3 * R[j] && R[j] > G[j] && drop > -3 && drop < 32)) return false;
    }
    return L[i] - L[i + 5 * step] > 30;
  };
  const [x0, y0, x1, y1] = crop;
  for (const [dy, dx] of [[0, 1], [1, 0], [1, 1], [1, -1]])
    for (const s of [1, -1]) {
      const sy = dy * s, sx = dx * s;
      for (let y = Math.max(y0, 13); y < Math.min(y1, H - 13); y++)
        for (let x = Math.max(x0, 13); x < Math.min(x1, W - 13); x++) {
          const i = y * W + x;
          if (D[i] || bad[i]) continue;
          const a = (y - sy) * W + (x - sx), b = (y - 2 * sy) * W + (x - 2 * sx);
          if (!D[a] && !D[b]) continue;
          const lc = Math.min(L[a], L[b]);
          if (!(L[i] > lc + 20)) continue;
          let beyond = 0;
          for (let k = 2; k <= 12; k++) beyond = Math.max(beyond, L[(y + k * sy) * W + (x + k * sx)]);
          if (L[i] > beyond + 20 && !(G[i] - R[i] > 6 && G[i] - B[i] > 12) && !slope(i, sy * W + sx)) bad[i] = 1;
        }
    }
  const runs = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (bad[i] !== 1) continue;
    let size = 0;
    const stack = [i];
    bad[i] = 2;
    while (stack.length) {
      const j = stack.pop(), y = Math.floor(j / W), x = j % W;
      size++;
      for (let ddy = -1; ddy <= 1; ddy++)
        for (let ddx = -1; ddx <= 1; ddx++) {
          const q = (y + ddy) * W + (x + ddx);
          if (y + ddy >= 0 && y + ddy < H && x + ddx >= 0 && x + ddx < W && bad[q] === 1) (bad[q] = 2), stack.push(q);
        }
    }
    total += size;
    runs.push(size);
  }
  return { total, runs: runs.sort((a, b) => b - a) };
}
