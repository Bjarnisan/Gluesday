/** Who holds the page's memory: a heap snapshot of the browser, every array buffer booked to whoever holds it by the shortest way (heap.mjs, and tests/perf/changes3d.mjs --heap). */
/** Whose it is, by the way to it: the first that fits. */
export const WHOSE = [
  ['drawing: noise and paper textures', /freeThree|texels|source\.data/],
  ['glue: grids of the Standard view (HotEntry.plan)', /strokes.*\.(plan|from)\b/],
  ['glue: grids noted for the next settling (calls)', /\bcalls\b/],
  ['glue: the shapes of strokes', /\b(quick|slow)\b.*height/],
  ['glue: pressed, packed', /packed/],
  ['glue: over pieces, quick', /\b(overs|lastOver)\b/],
  ['glue: maps, kept (strokes.ts today, made)', /\b(today|made)\b.*(under|surf|height|glit|away|dome|data|steps|parts|sim)\b.*|HotMap/],
  ['glue: heights of 3D paper (fields)', /\b(shown|known|laid|fields)\b.*\b(d|z|extra|top|base|ground)\b|(shown|known).*laid/],
  ['glue: lattices of 3D paper (plans)', /plans/],
  ['glue: meshes', /solids/],
  ['heights: tops and grounds (scene3d)', /\b(top|bares|covered|support|lands)\b/],
  ['heights: meshes of sheets', /mesh/],
  ['pieces: distance fields', /fields/],
  ['pieces: prints (albedo)', /albedo|plain|soft/],
  ['pieces: glue maps', /\bglue\b/],
  ['pieces: other', /pieces|built|cut\b/],
];

/** The snapshot out of its bytes: with many small things in the page it is longer than a text can be, so its lists of numbers are read one by one. */
function read(b) {
  const at = (k) => b.indexOf(`"${k}":[`) + k.length + 4, list = (k, n) => {
    const out = new Float64Array(n);
    let i = at(k), v = 0, had = false, m = 0;
    for (; ; i++) {
      const c = b[i];
      if (c >= 48 && c <= 57) (v = v * 10 + c - 48), (had = true);
      else if (c === 44 || c === 93) { if (had) out[m++] = v; v = 0; had = false; if (c === 93) break; }
    }
    return out.subarray(0, m);
  };
  const head = b.subarray(0, b.indexOf('"nodes":[')).toString(), { snapshot } = JSON.parse(`${head.slice(0, head.lastIndexOf(','))}}`), { meta } = snapshot;
  const nodes = list('nodes', snapshot.node_count * meta.node_fields.length + 8), edges = list('edges', snapshot.edge_count * meta.edge_fields.length + 8), from = b.lastIndexOf('"strings":[') + 10;
  return { snapshot, nodes, edges, strings: JSON.parse(b.subarray(from, b.lastIndexOf(']') + 1).toString()) };
}

export function book(text) {
  const s = read(text), M = s.snapshot.meta, F = M.node_fields, E = M.edge_fields, N = s.nodes, D = s.edges, S = s.strings, nf = F.length, ef = E.length;
  const [ty, nm, sz, ec, id] = ['type', 'name', 'self_size', 'edge_count', 'id'].map((k) => F.indexOf(k)), [et, en, to] = ['type', 'name_or_index', 'to_node'].map((k) => E.indexOf(k));
  const kinds = M.node_types[ty], ways = M.edge_types[et], n = N.length / nf, first = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) first[i + 1] = first[i] + N[i * nf + ec];
  const from = new Int32Array(n).fill(-1), by = new Int32Array(n).fill(-1), seen = new Uint8Array(n), q = new Uint32Array(n);
  let head = 0, tail = 1;
  seen[0] = 1;
  while (head < tail) {
    const i = q[head++];
    for (let e = first[i]; e < first[i + 1]; e++) {
      const kind = ways[D[e * ef + et]], k = D[e * ef + to] / nf;
      if (kind === 'weak' || seen[k]) continue;
      // (a WeakMap's table does not hold what is in it: the key does)
      if (kind === 'internal' && /-> value .* pair in WeakMap/.test(S[D[e * ef + en]]) && S[D[e * ef + en]].includes(`(table @${N[i * nf + id]})`)) continue;
      seen[k] = 1; from[k] = i; by[k] = e; q[tail++] = k;
    }
  }
  const nameOf = (e) => { const kind = ways[D[e * ef + et]], v = D[e * ef + en]; return kind === 'element' || kind === 'hidden' ? '' : S[v]; };
  const list = [], lost = { bytes: 0 };
  for (let i = 0; i < n; i++) {
    if (kinds[N[i * nf + ty]] !== 'native' || !/ArrayBufferData/.test(S[N[i * nf + nm]])) continue;
    const bytes = N[i * nf + sz];
    if (!seen[i]) { lost.bytes += bytes; continue; }
    const way = [];
    for (let k = i; k > 0; k = from[k]) { const w = nameOf(by[k]); if (w && !/^(backing_store|buffer|table|elements|properties|context|previous|map|__proto__|shared_function_info|scope_info|extension)$/.test(w) && way[0] !== w) way.unshift(w); }
    list.push({ bytes, way: way.join('.') });
  }
  return { list, lost: lost.bytes };
}

/** `cdp`: a session of the browser's own tools; `most`: so many of the largest holders one by one. */
export async function snapshot(cdp, most = 0) {
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const parts = [], take = (e) => parts.push(Buffer.from(e.chunk));
  cdp.on('HeapProfiler.addHeapSnapshotChunk', take);
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', take);
  const { list, lost } = book(Buffer.concat(parts)), table = new Map();
  for (const { bytes, way } of list) { const w = WHOSE.find(([, r]) => r.test(way))?.[0] ?? 'other'; table.set(w, (table.get(w) ?? 0) + bytes); }
  const pictures = {};
  for (const kind of ['ImageBitmap', 'ImageData', 'OffscreenCanvas', 'HTMLCanvasElement']) {
    const { result: proto } = await cdp.send('Runtime.evaluate', { expression: `${kind}.prototype` }), { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { return [this.length, this.reduce((n, q) => n + 4 * q.width * q.height, 0)]; }', returnByValue: true });
    pictures[kind] = result.value;
    await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
  }
  for (const [k, [n, bytes]] of Object.entries(pictures)) if (k !== 'ImageData') table.set(`pictures: ${n} ${k}`, bytes);
  const largest = new Map();
  for (const { bytes, way } of list) { const w = way.replace(/\d+/g, '#'), o = largest.get(w) ?? [0, 0]; largest.set(w, [o[0] + bytes, o[1] + 1]); }
  return { table: [...table], all: list.reduce((n, q) => n + q.bytes, 0), lost, ways: [...largest].sort((a, b) => b[1][0] - a[1][0]).slice(0, most) };
}
