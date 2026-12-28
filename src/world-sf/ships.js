// Ships under way and at anchor with their wakes (docs/visual/world.md): the Bosphorus and Marmara, İzmir's gulf, San Francisco Bay.
// An empty sea has no scale from the air. Three hulls as instanced meshes, one instanced quad for the wakes and, at night, one
// Points for the lamps: at most five draws. Loaded once the game is playable (index.js); not on phones; fewer and nearer on low
// quality. Scenery only: no collisions, not in the sim. Routes: least-cost paths over the maps' depth charts, clear of the shore.
import * as THREE from 'three';

// [x, z] in world metres. The Türkiye map shares İstanbul's origin, so it takes İstanbul's traffic as it is.
const BOSPHORUS = [[-26016,21984],[-25056,21461],[-20512,16931],[-19936,16527],[-19424,16480],[-9696,16409],[-9248,16282],[-8608,15711],[1247,5856],[1712,5344],[1840,5088],[1881,4832],[1889,928],[1918,608],[1986,416],[2163,160],[2592,-275],[4063,-1456],[4893,-2215],[5233,-2592],[5391,-2848],[6300,-4703],[6349,-4959],[6351,-5405],[6407,-5587],[6527,-5750],[6970,-6134],[7173,-6496],[7212,-6752],[7191,-7264],[7027,-8096],[7082,-8544],[7508,-9568],[8240,-10528],[8310,-10720],[8345,-10976],[8345,-11680],[8282,-12000],[8129,-12256],[7653,-12832],[7539,-13152],[7523,-15328],[7550,-15584],[7618,-15776],[8280,-16608],[8380,-16800],[8550,-17312],[8758,-17632],[10653,-19552],[10984,-19936],[11185,-20320],[11619,-21472],[12458,-22432],[12987,-23328],[17628,-28000],[18032,-28576],[18079,-29088],[18081,-36128]];
const ISTANBUL = {
  routes: [
    { path: BOSPHORUS, side: 95, n: 22, kinds: ['box', 'tank', 'tank', 'box'], v: 5.6 },
    { path: [[-26016,24032],[-18464,24033],[-9056,24223],[6304,24228],[8416,24474],[12960,24480],[13792,24755],[15264,26177],[15776,26388],[27168,26396],[28000,26016]], side: 260, n: 9, kinds: ['tank', 'box'], v: 6.4 },
    { path: [[544,800],[926,657],[1108,683],[1266,784],[1407,998],[1609,1760],[1742,2016],[2019,2336],[3296,3616]], side: 45, n: 4, kinds: ['ferry'], v: 6.2 },
    { path: [[544,800],[928,638],[1632,596],[1888,538],[2144,385],[2848,-224]], side: 40, n: 3, kinds: ['ferry'], v: 5.6 },
    { path: [[2656,-1312],[2460,-96],[2296,544],[2259,1248],[2158,1887],[2164,2143],[2213,2335],[2319,2527],[2720,2972],[3104,3278],[3424,3360]], side: 30, n: 3, kinds: ['ferry'], v: 6.2 },
    { path: [[1824,-544],[1910,-332],[1948,-30],[1958,4576],[1999,4832],[2127,5088],[2592,5600],[12320,15328]], side: 70, n: 6, kinds: ['ferry'], v: 7.4 },
  ],
  anchored: [[-3625,6288],[-6327,8931],[-9390,12640],[-10733,12171],[-6203,11889],[-8030,11075],[-11445,10989],[-3897,7599],[-1905,6324],[-4991,8012],[-6617,10253],[-8418,9213],[-7884,12213],[-9054,10963],[-11180,9536]],
};
const IZMIR = {
  routes: [
    { path: [[-235392,237440],[-230784,238216],[-229248,238906],[-227712,240262],[-211584,256260],[-210048,257028],[-206738,257228],[-205388,257853],[-189056,274265],[-187776,275291],[-184704,277220],[-176768,284748],[-171392,289386],[-169600,290173],[-167296,290425],[-159360,290407],[-158336,290249],[-157056,289664]], side: 160, n: 14, kinds: ['box', 'tank'], v: 6.2 },
    { path: [[-155520,290688],[-156544,288384]], side: 60, n: 3, kinds: ['ferry'], v: 6.2 },
  ],
  anchored: [[-176578,289283],[-164902,288792],[-173254,289799],[-175822,286783],[-163013,289160],[-166621,289451]],
};
const FLEETS = {
  ist: ISTANBUL,
  tr: { routes: [...ISTANBUL.routes, ...IZMIR.routes], anchored: [...ISTANBUL.anchored, ...IZMIR.anchored] },
  sf: {
    routes: [
      { path: [[-50016,-29984],[-49056,-29461],[-44512,-24931],[-43872,-24510],[-43424,-24480],[-20192,-24415],[-17632,-24340],[-17056,-24076],[-14496,-21542],[-14176,-21285],[-13920,-21182],[-10784,-21153],[-10272,-21250],[-10080,-21374],[-9136,-22253],[-8847,-22371],[-6560,-22242],[-2144,-22169],[-1888,-22128],[-1632,-22000],[-352,-20807],[435,-20228],[674,-20109],[1632,-19943],[3488,-19933]], side: 60, n: 12, kinds: ['box', 'tank', 'box'], v: 6 },
      { path: [[-1370,-19660],[-1414,-19935],[-1476,-20255],[-1651,-20511],[-2080,-20948],[-2464,-21253],[-2976,-21531],[-3296,-21633],[-3936,-21711],[-4256,-21886],[-8672,-26272]], side: 45, n: 3, kinds: ['ferry'], v: 8 },
      { path: [[-1370,-19500],[-1248,-19504],[-992,-19435],[-160,-18852],[96,-18750],[2144,-18716],[2464,-18672],[2784,-18497],[3296,-18034],[3552,-17857],[4383,-17602],[5215,-17232]], side: 25, n: 2, kinds: ['ferry'], v: 8 },
      { path: [[-1370,-19720],[-1416,-20128],[-1487,-20512],[-1613,-20768],[-1981,-21280],[-2068,-21600],[-2081,-26592],[-2110,-26912],[-2178,-27104],[-2593,-27616],[-8992,-34016]], side: 45, n: 3, kinds: ['ferry'], v: 9 },
    ],
    anchored: [[4594,-14593],[4873,-9066],[1660,-14919],[5157,-10282],[6208,-7767],[1965,-13630],[3161,-7097]],
  },
};

// ---------------------------------------------------------------- hulls (bow toward -z, waterline at y = 0)
const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** Triangles with flat normals and one colour per face. */
function builder() {
  const pos = [], nor = [], col = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tri = (p, q, r, k) => {
    a.set(...p); b.set(...q).sub(a); c.set(...r).sub(a); b.cross(c).normalize();
    pos.push(...p, ...q, ...r); for (let i = 0; i < 3; i++) { nor.push(b.x, b.y, b.z); col.push(...k); }
  };
  const quad = (p, q, r, s, k) => { tri(p, q, r, k); tri(p, r, s, k); };
  return {
    box(x, y, z, w, h, l, k, top = k) {
      const X = w / 2, Z = l / 2, y1 = y + h;
      quad([x - X, y1, z + Z], [x + X, y1, z + Z], [x + X, y1, z - Z], [x - X, y1, z - Z], top);
      quad([x - X, y, z + Z], [x + X, y, z + Z], [x + X, y1, z + Z], [x - X, y1, z + Z], k); quad([x + X, y, z - Z], [x - X, y, z - Z], [x - X, y1, z - Z], [x + X, y1, z - Z], k);
      quad([x + X, y, z + Z], [x + X, y, z - Z], [x + X, y1, z - Z], [x + X, y1, z + Z], k); quad([x - X, y, z - Z], [x - X, y, z + Z], [x - X, y1, z + Z], [x - X, y1, z - Z], k);
    },
    /** outline: [z, half width at the waterline, half width at the deck, deck height] from bow to stern */
    hull(outline, boot, side, deck) {
      for (let i = 0; i + 1 < outline.length; i++) {
        const [z0, w0, d0, h0] = outline[i], [z1, w1, d1, h1] = outline[i + 1], m = 0.18;
        const at = (z, w, d, h, t) => [w + (d - w) * t, -1 + (h + 1) * t, z];
        for (const s of [1, -1]) for (const [t0, t1, k] of [[0, m, boot], [m, 1, side]]) {
          const f = (p) => [p[0] * s, p[1], p[2]], p = f(at(z0, w0, d0, h0, t0)), q = f(at(z1, w1, d1, h1, t0)), r = f(at(z1, w1, d1, h1, t1)), u = f(at(z0, w0, d0, h0, t1));
          if (s > 0) quad(q, p, u, r, k); else quad(p, q, r, u, k);
        }
        quad([-d1, h1, z1], [d1, h1, z1], [d0, h0, z0], [-d0, h0, z0], deck);
      }
      const [z, w, d, h] = outline.at(-1); quad([-w, -1, z], [w, -1, z], [d, h, z], [-d, h, z], side);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [n, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, 3));
      return g;
    },
  };
}
const WHITE = C('#e4e4de'), GLASS = C('#28323a'), RED = C('#7c2f26'), GREY = C('#8d9294');
const HULLS = {
  /** Container ship, 210 m. */
  box() {
    const b = builder(), k = ['#8a3b2c', '#2f5d86', '#b9b4a6', '#3f7059', '#b5762f', '#6d7378', '#96502f', '#27496b'].map(C);
    b.hull([[-105, 0.4, 3, 15], [-88, 8, 13, 14], [-66, 15, 16, 12], [70, 16, 16, 12], [98, 13, 16, 12], [105, 11, 15, 12]], RED, C('#23384d'), C('#5b4a40'));
    for (let i = 0, n = 0; i < 11; i++) {
      const z = -76 + i * 13.6 + (i > 7 ? 16 : 0), tall = [3, 4, 5, 5, 4, 5, 5, 4, 3, 4, 3][i];
      for (let j = 0; j < 4; j++) b.box(-11.4 + j * 7.6, 12, z, 7.3, 2.6 * (tall - ((i * 5 + j * 3) % 3 === 0 ? 1 : 0)), 12.4, k[(n = n * 3 + i + j) % 8], k[(n + j) % 8]);
    }
    b.box(0, 12, 35.5, 30, 20, 9, WHITE); b.box(0, 27, 31.2, 28, 2.4, 1, GLASS); b.box(0, 32, 37, 8, 7, 5, C('#c4572b'));
    return { geometry: b.geometry(), length: 210, beam: 32, lamps: [[0, 40, 36], [0, 18, 100]] };
  },
  /** Tanker or bulk carrier, 180 m. */
  tank() {
    const b = builder(), deck = C('#7d4a3a');
    b.hull([[-90, 0.4, 3, 12], [-76, 9, 12.5, 11], [-58, 15, 15.5, 9], [66, 15.5, 15.5, 9], [84, 12, 15, 9.5], [90, 10, 14, 9.5]], RED, C('#1f2326'), deck);
    for (let i = 0; i < 6; i++) b.box(0, 9, -54 + i * 18, 15, 1.7, 12.5, C('#8f6a55'));
    b.box(0, 9, -6, 2.4, 3.2, 118, GREY); b.box(0, 9, -8, 1.2, 12, 1.2, WHITE);
    b.box(0, 9.5, 68, 26, 15, 13, WHITE); b.box(0, 20.5, 61.2, 25, 2.2, 1, GLASS); b.box(0, 24.5, 68, 30, 2.6, 7, WHITE); b.box(0, 24.5, 79, 7, 7, 6, C('#2b4f73'));
    return { geometry: b.geometry(), length: 180, beam: 31, lamps: [[0, 32, 66], [0, 16, -80]] };
  },
  /** City ferry, 72 m: two white decks, dark window bands, a yellow funnel with a black top. */
  ferry() {
    const b = builder();
    b.hull([[-36, 0.5, 2, 5.2], [-28, 4.6, 5.6, 4.6], [-17, 6.2, 6.8, 4.2], [20, 6.2, 6.8, 4.2], [31, 4.6, 6, 4.4], [36, 2.6, 4, 4.6]], C('#5c2420'), WHITE, C('#a58d6a'));
    b.box(0, 4.2, 1, 12.6, 3, 50, WHITE); b.box(0, 5.4, 1, 12.9, 1.1, 47, GLASS); b.box(0, 7.2, 1, 11.6, 2.8, 42, WHITE, C('#cfccc0')); b.box(0, 8.3, 1, 11.9, 1.1, 39, GLASS);
    b.box(0, 10, -14, 7.5, 2.6, 6, WHITE); b.box(0, 11, -17.2, 7, 1, 0.5, GLASS); b.box(0, 10, 4, 3.2, 4.6, 5, C('#d9a21c')); b.box(0, 14.6, 4, 3.3, 1.3, 5.1, C('#1b1b1b'));
    return { geometry: b.geometry(), length: 72, beam: 14, lamps: [[0, 17, 4], [0, 6, 24]] };
  },
};

/** Wake: a turbulent band astern and the two arms of the bow wave, as alpha. v = 0 at the bow. Seeded, the same on every visit. */
function wakeTexture(W = 64, H = 256) {
  const d = new Uint8Array(W * H * 4); let s = 99;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const row = Array.from({ length: H }, rnd);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / (H - 1), u = Math.abs((x + 0.5) / W * 2 - 1), n = 0.55 + 0.45 * rnd(), patch = 0.7 + 0.3 * row[(y >> 3) * 7 % H];
    const band = Math.exp(-((u / (0.055 + 0.06 * v)) ** 2)) * Math.min(1, Math.max(0, (v - 0.07) / 0.05)) * (1 - v) ** 1.25 * 0.95;
    const arm = Math.exp(-(((u - 0.05 - 0.90 * v) / (0.022 + 0.05 * v)) ** 2)) * Math.max(0, 1 - v * 1.15) ** 2.2 * 0.75;
    d.set([255, 255, 255, Math.round(255 * Math.min(1, (band + arm) * n * patch) * Math.min(1, (1 - v) * 8))], (y * W + x) * 4);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  Object.assign(t, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true });
  return t;
}

/** Distance along a path -> position and heading (rounded over the corners by looking 60 m ahead and back). */
export function createRoute(path) {
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const length = at.at(-1);
  const point = (s, out) => {
    s = Math.min(length, Math.max(0, s));
    let lo = 0, hi = at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; }
    const k = (s - at[lo]) / (at[hi] - at[lo] || 1);
    out[0] = path[lo][0] + (path[hi][0] - path[lo][0]) * k; out[1] = path[lo][1] + (path[hi][1] - path[lo][1]) * k;
    return out;
  };
  const p = [0, 0], q = [0, 0];
  return {
    length,
    /** out = { x, z, dx, dz }: `side` metres to the right of the way. */
    sample(s, side, back, out) {
      point(s - 60, p); point(s + 60, q);
      let dx = q[0] - p[0], dz = q[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (back) { dx = -dx; dz = -dz; }
      out.x = (p[0] + q[0]) / 2 - dz * side; out.z = (p[1] + q[1]) / 2 + dx * side; out.dx = dx; out.dz = dz;
      return out;
    },
  };
}

const DWELL = 150;   // s at each end
/** Where a ship is at time t (s): out = { x, z, dx, dz, way } (way 0..1: how much of a wake it has). Exported for the tests. */
export function shipAt(ship, t, out) {
  if (!ship.route) { Object.assign(out, ship.pose); return out; }
  const run = ship.route.length / ship.v, T = 2 * (run + DWELL);
  let u = (t + ship.phase * T) % T, back = false;
  if (u > run + DWELL) { u -= run + DWELL; back = true; }
  const moving = Math.min(u, run), s = moving * ship.v;
  ship.route.sample(back ? ship.route.length - s : s, ship.side, back, out);
  if (u > run) {   // turns on the spot, away from the quay's lane to the way back's
    const k = (u - run) / DWELL, e = k * k * (3 - 2 * k), a = Math.PI * e, c = Math.cos(a), n = Math.sin(a), { dx, dz } = out;
    out.x += dz * ship.side * 2 * e; out.z -= dx * ship.side * 2 * e;
    out.dx = dx * c - dz * n; out.dz = dx * n + dz * c;
  }
  out.way = Math.min(1, moving / 60, Math.max(0, run - u) / 40);
  return out;
}

export function fleet(mapId) {
  const f = FLEETS[mapId]; if (!f) return [];
  const ships = []; let k = 0;
  f.routes.forEach((r, j) => {
    const route = createRoute(r.path), v = r.v * (0.92 + 0.16 * ((j * 0.618) % 1));   // (one speed for all on a route: nobody runs into the ship ahead)
    for (let i = 0; i < r.n; i++, k++) ships.push({ kind: r.kinds[i % r.kinds.length], route, side: r.side, v, phase: (i + 0.35 * ((k * 0.7548) % 1)) / r.n });
  });
  // at anchor: bows into the wind (north east), a few degrees apart
  f.anchored.forEach(([x, z], i) => { const a = 0.7 + 0.35 * Math.sin(i * 2.4); ships.push({ kind: i % 3 ? 'tank' : 'box', pose: { x, z, dx: Math.sin(a), dz: -Math.cos(a), way: 0 } }); });
  return ships;
}

const LAMPS = [[0.96, 0.86], [0.72, 0.40]];   // green and blue of the masthead light and of the deck's (red 1)
const RANGE = { box: 34000, tank: 32000, ferry: 13000 };   // m: about two pixels long
/** { object, update(dt, camera), setQuality(q) } or null where the map has no ships. */
export function createShips({ map, quality, nightK = 0, regional = false }) {
  const ships = fleet((map && map.id) || 'sf');
  if (!ships.length) return null;
  // Low water quality keeps every other hull. Preserve the exact Istanbul
  // ordering before adding Izmir traffic in the shared World country grid.
  if (regional && map?.id === 'tr') {
    const anchors = ships.splice(ships.length - FLEETS.tr.anchored.length, ISTANBUL.anchored.length);
    const crossing = ISTANBUL.routes.reduce((total, route) => total + route.n, 0);
    ships.splice(crossing, 0, ...anchors);
  }
  const object = new THREE.Group(); object.name = 'sf-ships';
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }); paint.name = 'sf-ship';
  const kinds = {};
  const instanced = (g, m, n, name) => {
    const o = new THREE.InstancedMesh(g, m, n);
    Object.assign(o, { name, count: 0, visible: false, frustumCulled: false, castShadow: false, receiveShadow: false });
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); object.add(o); return o;
  };
  for (const id of Object.keys(HULLS)) {
    const n = ships.filter((s) => s.kind === id).length; if (!n) continue;
    const h = HULLS[id](); kinds[id] = { ...h, mesh: instanced(h.geometry, paint, n, 'sf-ship-' + id), n: 0 };
  }
  const quad = new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);   // z 0 (bow) .. 1 (astern)
  const uv = quad.attributes.uv, qp = quad.attributes.position; for (let i = 0; i < uv.count; i++) uv.setY(i, qp.getZ(i));
  const foam = new THREE.MeshLambertMaterial({ color: 0xdfe8ea, map: wakeTexture(), transparent: true, depthWrite: false }); foam.name = 'sf-wake';
  const wakes = instanced(quad, foam, ships.length, 'sf-wakes'); wakes.renderOrder = 1;
  let lamps = null;
  if (nightK > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ships.length * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ships.length * 6), 3).setUsage(THREE.DynamicDrawUsage));
    lamps = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));   // (fog would add the air's light to every lamp)
    lamps.name = 'sf-ship-lamps'; lamps.frustumCulled = false; object.add(lamps);
  }
  let reach = 1, few = false, time = 0;
  const setQuality = (q) => { few = !!q && q.water === 'simple'; reach = few ? 0.4 : q && q.water === 'medium' ? 0.75 : 1; };
  setQuality(quality);
  const m = new THREE.Matrix4(), at = {}, EDGE = 0.12;
  return {
    object, setQuality, ships,
    dispose() {
      object.removeFromParent();
      for (const child of object.children) {
        if (child.isInstancedMesh) child.dispose();
        child.geometry.dispose();
      }
      paint.dispose(); foam.map.dispose(); foam.dispose(); lamps?.material.dispose();
    },
    update(dt, camera) {
      time += dt;
      for (const k in kinds) kinds[k].n = 0;
      let w = 0, l = 0; const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      for (let i = 0; i < ships.length; i++) {
        const s = ships[i]; if (few && i % 2) continue;
        shipAt(s, time, at);
        const K = kinds[s.kind], far = Math.hypot(at.x - cx, cy, at.z - cz) / (RANGE[s.kind] * reach);
        if (far > 1) continue;
        const { dx, dz } = at, sink = far > 1 - EDGE ? (far - 1 + EDGE) / EDGE : 0;   // (the last tenth of the range: it sinks away instead of popping)
        m.set(-dz, 0, -dx, at.x, 0, 1, 0, -sink * K.length * 0.2, dx, 0, -dz, at.z, 0, 0, 0, 1);
        K.mesh.setMatrixAt(K.n++, m);
        const way = at.way * (1 - sink);   // (the wake shrinks with it)
        if (way > 0.02) {
          const L = K.length * (s.kind === 'ferry' ? 7 : 5.5) * way, W = K.beam * 1.4 + L * 0.34, b = K.length * 0.5;
          m.set(-dz * W, 0, -dx * L, at.x + dx * b, 0, 1, 0, 0.5, dx * W, 0, -dz * L, at.z + dz * b, 0, 0, 0, 1);
          wakes.setMatrixAt(w++, m);
        }
        if (lamps) {   // (a point is as large at 20 km as at 1: it dims instead)
          const { position, color } = lamps.geometry.attributes, k = Math.min(1, 2500 / Math.hypot(at.x - cx, cy, at.z - cz));
          K.lamps.forEach(([x, y, z], j) => { color.setXYZ(l, k, k * LAMPS[j][0], k * LAMPS[j][1]); position.setXYZ(l++, at.x - dz * x - dx * z, y, at.z + dx * x - dz * z); });
        }
      }
      for (const k in kinds) { const { mesh, n } = kinds[k]; mesh.count = n; mesh.visible = n > 0; if (n) mesh.instanceMatrix.needsUpdate = true; }
      wakes.count = w; wakes.visible = w > 0; if (w) wakes.instanceMatrix.needsUpdate = true;
      if (lamps) { lamps.geometry.setDrawRange(0, l); lamps.visible = l > 0; lamps.geometry.attributes.position.needsUpdate = lamps.geometry.attributes.color.needsUpdate = true; }
    },
  };
}
