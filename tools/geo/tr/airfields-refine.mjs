// Splits the triangles of a flat mesh until it follows the ground: longest edge first, both neighbours of an edge at once,
// so that no crack opens inside the mesh. Only triangles that miss the ground by more than `tolerance` get smaller.
//   mesh: { p: Float32Array [x, z, …], i: indices, attrs: { name: { a: typed array, n: components, step?: true } } }
// (step: a label such as a paint colour, taken from one end instead of mixed)

export function refine({ p, i: index, attrs = {} }, height, { tolerance = .03, shortest = 5 } = {}) {
  const P = Array.from(p), names = Object.keys(attrs), A = names.map(k => Array.from(attrs[k].a)), H = [];
  for (let v = 0; v < P.length; v += 2) H.push(height(P[v], P[v+1]));
  const T = [], edges = new Map();                       // edge -> the triangles on it
  const id = (a, b) => a < b ? a*4294967+b : b*4294967+a;
  const link = t => { for (let k = 0; k < 3; k++) { const e = id(T[t][k], T[t][(k+1)%3]); (edges.get(e) || edges.set(e, []).get(e)).push(t); } };
  const unlink = t => { for (let k = 0; k < 3; k++) { const e = id(T[t][k], T[t][(k+1)%3]), l = edges.get(e); l.splice(l.indexOf(t), 1); } };
  for (let t = 0; t < index.length; t += 3) { T.push([index[t], index[t+1], index[t+2]]); link(T.length-1); }
  const length = (a, b) => Math.hypot(P[2*a]-P[2*b], P[2*a+1]-P[2*b+1]);
  const longest = t => { const [a, b, c] = T[t], l = [length(a, b), length(b, c), length(c, a)]; const m = Math.max(...l); return [l.findIndex(v => v > m-1e-6), m]; };
  const at = (a, b, c, u, v, w) => Math.abs(height(u*P[2*a]+v*P[2*b]+w*P[2*c], u*P[2*a+1]+v*P[2*b+1]+w*P[2*c+1])-u*H[a]-v*H[b]-w*H[c]);
  function misses(t) {
    const [a, b, c] = T[t], n = Math.max(2, Math.min(8, Math.ceil(longest(t)[1]/6)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n-i; j++) if (at(a, b, c, i/n, j/n, (n-i-j)/n) > tolerance) return true;
    return false;
  }
  const middle = new Map(), fresh = [];
  function split(a, b) {
    const e = id(a, b);
    if (middle.has(e)) return middle.get(e);
    const m = H.length;
    P.push((P[2*a]+P[2*b])/2, (P[2*a+1]+P[2*b+1])/2);
    H.push(height(P[2*m], P[2*m+1]));
    names.forEach((k, q) => { const { n, step } = attrs[k]; for (let c = 0; c < n; c++) A[q].push(step ? A[q][a*n+c] : (A[q][a*n+c]+A[q][b*n+c])/2); });
    middle.set(e, m);
    return m;
  }
  function bisect(t, k) {
    const a = T[t][k], b = T[t][(k+1)%3], c = T[t][(k+2)%3];
    const others = edges.get(id(a, b)).filter(o => o !== t);
    const m = split(a, b);
    for (const o of [t, ...others]) {
      const j = [0, 1, 2].find(j => id(T[o][j], T[o][(j+1)%3]) === id(a, b)), [x, y, z] = [T[o][j], T[o][(j+1)%3], T[o][(j+2)%3]];
      unlink(o);
      T[o] = [x, m, z]; link(o);
      T.push([m, y, z]); link(T.length-1);
      fresh.push(o, T.length-1);
    }
    return c;
  }
  let queue = T.map((_, t) => t);
  while (queue.length) {
    for (const first of queue) {
      if (!misses(first) || longest(first)[1] < shortest*1.42) continue;
      // follow the longest edges until two triangles agree on theirs
      for (let guard = 0; guard < 64; guard++) {
        let t = first, k = longest(t)[0];
        for (let hop = 0; hop < 64; hop++) {
          const e = id(T[t][k], T[t][(k+1)%3]), o = edges.get(e).find(o => o !== t);
          if (o === undefined) break;
          const [q] = longest(o);
          if (id(T[o][q], T[o][(q+1)%3]) === e || longest(o)[1] < longest(t)[1]+1e-6) break;
          t = o; k = q;
        }
        const before = T[first];
        bisect(t, k);
        if (T[first] !== before) break;
      }
    }
    queue = [...new Set(fresh.splice(0))];
  }
  const out = { p: Float32Array.from(P), i: Uint32Array.from(T.flat()), attrs: {} };
  names.forEach((k, q) => { out.attrs[k] = { ...attrs[k], a: attrs[k].a.constructor.from(A[q], v => attrs[k].a instanceof Float32Array ? v : Math.round(v)) }; });
  return out;
}

/** A fence line [[x, z], …] with a post more wherever the ground leaves its straight pieces by more than `miss` m. The game
 *  (airports_extras.js lightFence) cuts every edge into pieces of about 12 m and sets their ends on the ground: at the edge
 *  of a 3 m bank such a piece hung 0.85 m in the air. An edge whose pieces are all good stays as it is. */
export function bendLine(line, height, { step = 12, miss = .15, shortest = 1 } = {}) {
  const out = [line[0]], at = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t], len = (a, b) => Math.hypot(b[0]-a[0], b[1]-a[1]);
  const worst = (a, b) => {
    const h0 = height(...a), h1 = height(...b), n = Math.max(4, Math.ceil(len(a, b)/1.5)); let d = 0, t = .5;
    for (let k = 1; k < n; k++) { const e = Math.abs(h0+(h1-h0)*k/n-height(...at(a, b, k/n))); if (e > d) { d = e; t = k/n; } }
    return { d, t };
  };
  const put = (a, b) => {
    const { d, t } = worst(a, b), c = at(a, b, t).map(v => Math.round(v*100)/100);
    if (d <= miss || Math.min(len(a, c), len(c, b)) < shortest/2) { out.push(b); return; }
    put(a, c); put(c, b);
  };
  for (let i = 1; i < line.length; i++) {
    const a = line[i-1], b = line[i], n = Math.max(1, Math.round(len(a, b)/step)), cuts = Array.from({ length: n+1 }, (_, k) => k === 0 ? a : k === n ? b : at(a, b, k/n).map(v => Math.round(v*100)/100));
    if (cuts.every((c, k) => !k || worst(cuts[k-1], c).d <= miss)) out.push(b);
    else for (let k = 1; k <= n; k++) put(cuts[k-1], cuts[k]);
  }
  return out;
}
