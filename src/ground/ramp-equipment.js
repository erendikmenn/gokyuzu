import * as THREE from 'three';
import { rad, station, ease } from './ramp-traffic.js';

const bright=0xc3cfd1, yellow = 0xf6b430, steel = 0x79838a, dark = 0x303641, white = 0xe5e8e6;

// One instanced draw per shape and material. No shared resource here belongs
// to the GLB cache. The batch fills only when a service actually moves.
export function batch(root, name, geometry, count, lit = true) {
  const mat = lit ? new THREE.MeshStandardMaterial({ roughness: .68 }) : new THREE.MeshBasicMaterial();
  const mesh = new THREE.InstancedMesh(geometry, mat, count);
  mesh.name = name;
  mesh.count = 0;
  mesh.castShadow = mesh.receiveShadow = lit;
  root.add(mesh);
  const obj = new THREE.Object3D(), color = new THREE.Color();
  function emit(c, w, h, d) {
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    mesh.setMatrixAt(mesh.count, obj.matrix);
    mesh.setColorAt(mesh.count++, color.setHex(c));
  }
  return {
    box(c, p, w, h, d, heading = 0) {
      obj.position.copy(p);
      obj.rotation.set(0, -heading * rad, 0);
      emit(c, w, h, d);
    },
    beam(c, a, b, w, h) {
      obj.position.lerpVectors(a, b, .5);
      obj.lookAt(b.x, b.y, b.z);
      emit(c, w, h, a.distanceTo(b) + .012);
    },
    finish(show = true) {
      mesh.visible = show && mesh.count > 0;
      mesh.boundingSphere = null;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    reset() { mesh.count = 0; },
    show(flag) { mesh.visible = flag; },
    dispose() { mesh.removeFromParent(); mesh.dispose(); geometry.dispose(); mat.dispose(); },
  };
}

export function markings(root, stop, bays, stairs, ground) {
  const road = batch(root, 'service-bays', new THREE.BoxGeometry(), 112);
  const line = batch(root, 'nose-stop', new THREE.BoxGeometry(), 13, false);
  const paint = (p, w, d, color = white) => road.box(color, ground(p, .115), w, .015, d, p.h);
  function bay(center, w, l) {
    for (const s of [-1, 1]) paint(station(center, 0, s * w / 2), .16, l);
    paint(station(center, -l / 2), w, .16, yellow);
    for (let i = 0; i < 4; i++) paint(station(center, l / 2, w * (i - 1.5) / 4), w * .14, .16);
  }
  bay(bays.tug, 3.7, 7.4);
  bay(bays.tanker, 3.35, 10.5);
  bay(station(bays.train, -3.8), 2.65, 11.7);
  if (stairs) bay(station(bays.stairs, -.5), 3.3, 8.6);
  // Dashed equipment lane between fuel and baggage staging areas.
  const lane = Math.hypot(bays.tanker.x - stop.x, bays.tanker.z - stop.z);
  const length = Math.hypot(bays.train.x - stop.x, bays.train.z - stop.z) - 7;
  for (let d = 6; d < length; d += 3.2) {
    for (const r of [lane - 1.95, lane + 1.95]) paint(station(stop, -d, r), .16, 1.45);
  }
  road.finish();
  for (let d = 4; d <= 48; d += 4)
    line.box(0x62f5d0, ground(station(stop, -d), .11), .28, .035, 2.1, stop.h);
  line.box(0xffb550, ground(stop, .12), 6.8, .05, .52, stop.h);
  line.finish(false);
  return { taxi: line.show, dispose() { road.dispose(); line.dispose(); } };
}

export function equipment(root, ground) {
  const parts = batch(root, 'service-equipment', new THREE.BoxGeometry(), 340);
  const tubes = batch(root, 'hoses-and-hitches', new THREE.CylinderGeometry(.5, .5, 1, 14).rotateX(Math.PI / 2), 46);
  const { beam, box } = parts;
  const raised = (v, dy) => new THREE.Vector3(v.x, v.y + dy, v.z);
  const lerp = (a, b, k) => new THREE.Vector3().lerpVectors(a, b, k);
  const local = (p, d, r, y) => {
    const q = station(p, d, r);
    return new THREE.Vector3(q.x, p.y + y, q.z);
  };

  function bridge(cab, nose, door, k) {
    if (!k) return;
    const [d, r, sill] = door, h = nose.h;
    const from = ground(cab, cab.floor ?? 3.8);
    const to = local(nose, d, r - .78, sill);
    const end = lerp(from, to, ease(k));
    const reach = from.distanceTo(end);
    if (reach < .06) return;
    const head = { ...end, h };
    const segment = (color, a, b, y, width, height) =>
      beam(color, raised(a, y), raised(b, y), width, height);
    // Overlapping telescopic sleeves shrink in section towards the aircraft.
    for (let i = 0; i < 3; i++) {
      const a = lerp(from, end, i * .31), b = lerp(from, end, .38 + i * .31);
      const w = 2.94 - .13 * i;
      segment(white, a, b, 1.28, w, 2.6);
      segment(0x38516b, a, b, 1.52, w + .016, .84);
      segment(steel, a, b, -.1, w + .05, .23);
      segment(0xc1c7cd, a, b, 2.65 - .025 * i, w + .07, .18);
      segment(0x24354a,a,b,1.94,w+.023,.086);
      segment(steel,a,b,.998,w+.028,.11);
      segment(0x44535e,a,b,.182,w+.054,.098);
      segment(0x8fa0ad,a,b,2.772,w*.54,.112);
      for (let j = 0; j < 4; j++) {
        const v = lerp(a, b, j / 4);
        box(white, raised(v, 1.52), w + .045, .89, .075, Math.atan2(b.x - a.x, a.z - b.z) / rad);
      }
    }
    // The rubber collar faces the fuselage independently of the bridge azimuth.
    box(dark, raised(end, 1.28), .72, 2.62, 2.62, h);
    for (let i = 0; i < 5; i++)
      box(i % 2 ? 0x515a63 : dark, local(head, 0, .37 + .082 * i, 1.28), .083, 2.74, 2.72, h);
    box(yellow, local(head, 0, .38, -.035), .76, .07, 2.48, h);
    const foot = ground(head, 0);
    const base={...foot,h};
    for(const s of [-1,1]){
      const a=local(base,.681*s,0,.65),b=local(head,.681*s,0,-.02);
      tubes.beam(0x566775,a,lerp(a,b,.64),.388,.388);
      tubes.beam(bright,lerp(a,b,.62),b,.257,.257);
      for(const k of [.08,.147,.214])tubes.beam(k===.147?dark:yellow,lerp(a,b,k),lerp(a,b,k+.065),.403,.403);
      box(steel,local(head,s*.682,0,-.17),.796,.23,.46,h);
    }
    beam(steel,local(base,.68,0,.97),local(base,-.68,0,1.66),.102,.102);
    beam(steel,local(base,-.68,0,.97),local(base,.68,0,1.66),.102,.102);
    box(steel, raised(foot, .58), .65, .31, 2.2, h);
    for (const s of [-1, 1]) {
      const axle = { ...foot, h };
      tubes.beam(dark, local(axle, .87 * s, -.3, .32), local(axle, .87 * s, .3, .32), .64, .64);
    }
  }

  function marshal(stop, signal) {
    // Hold the marshaller to port of the tug's approach and the lead-in.
    const at = (x, y, d = 0) => local(stop, 8.1 + d, x - 4.5, y);
    const vest = 0xd8ed3a, navy = 0x273545, skin = 0xa67151;
    const ready = signal === 'stop', rest = signal === 'rest';
    box(vest, at(0, 1.15), .42, .58, .26, stop.h);
    for (const y of [1, 1.13]) box(white, at(0, y), .435, .055, .27, stop.h);
    box(skin, at(0, 1.56), .22, .26, .23, stop.h);
    box(yellow, at(0, 1.71, -.03), .29, .095, .35, stop.h);
    for (const s of [-1, 1]) {
      box(navy, at(.123 * s, 1.57), .065, .15, .12, stop.h);
      beam(navy, at(.11 * s, .89), at(.19 * s, .09), .17, .19);
      box(dark, at(.19 * s, .08, -.04), .16, .15, .29, stop.h);
      const elbow = at((rest ? .29 : .44) * s, rest ? 1.05 : 1.57);
      const hand = at((rest ? .31 : ready ? .23 : .61) * s, rest ? .77 : 1.8, -.13);
      beam(navy, at(.19 * s, 1.36), elbow, .14, .14);
      beam(navy, elbow, hand, .12, .12);
      box(white, hand, .105, .12, .12, stop.h);
      tubes.beam(0xff521b, hand, at((rest ? .38 : ready ? -.06 : .78) * s, rest ? .37 : 2.14, -.2), .055, .055);
    }
  }

  function stairs(p, floor, k) {
    const rise = (floor - 1.05) / 20;
    const deploy = ease((k - .85) / .15);
    const foot = 2.94 + deploy * 1.72;
    const start = 1.055 - .89 * deploy;
    const step = (d,y,h,depth) => {
      box(steel,local(p,d,0,y-.035),1.25,.07,depth,p.h);
      box(yellow,local(p,d+depth/2,0,y-.023),1.247,.047,.024,p.h);
      box(bright,local(p,d-depth/2,0,y+h/2),1.18,h,.022,p.h);
    };
    box(steel,local(p,2.165,0,1.018),1.26,.071,1.54,p.h);
    for (let i=0;i<6;i++) step(foot-i*.286*deploy,start+i*.15*deploy,.15*deploy+.001,.284);
    for (let i=1;i<=20;i++) step(1.525-i*.25,1.05+rise*i,i===20?.01:rise,.25);
    box(steel,local(p,-3.933,0,floor-.055),1.31,.11,.751,p.h);
    for (const s of [-1,1]) {
      const r=s*.63;
      const at=(d,y)=>local(p,d,r,y);
      for(const h of [-.126,.5,1]){
        const w=h<0?.12:.052;
        if(deploy>.001)beam(h>0?yellow:steel,at(foot,start+h),at(2.94,1.05+h),w,w);
        beam(h>0?yellow:steel,at(2.94,1.05+h),at(1.4,1.05+h),w,w);
        beam(h>0?yellow:steel,at(1.4,1.05+h),at(-3.55,floor+h),w,w);
        beam(h>0?yellow:steel,at(-3.55,floor+h),at(-4.26,floor+h),w,w);
      }
      for(const [d,y] of [[foot,start],[2.94,1.05],[1.4,1.05],[.17,1.05+rise*5],[-1.08,1.05+rise*10],
                          [-2.33,1.05+rise*15],[-3.55,floor],[-4.22,floor]])
        box(bright,at(d,y+.464),.054,1.15,.055,p.h);
      beam(steel,at(-2.6,.917),at(-.63,1+rise*8),.13,.14);
      beam(steel,at(.1,.93),at(-3.46,floor-.12),.146,.132);
      beam(steel,at(-2.5,1.03),at(-3.88,floor-.086),.14,.14);
      for(const d of [-1.39,1.39]){
        const offset=.962*s, bottom=.49*(1-deploy);
        box(steel,local(p,d,offset,.516+bottom/2),.1,1-bottom,.1,p.h);
        box(dark,local(p,d,offset,bottom+.044),.264,.086,.251,p.h);
      }
    }
  }

  function train(vehicles, nose, hold, k, t) {
    const [tractor, first, second] = vehicles;
    const palette=[0x325987,0x454143,0xad4435,0x244348,0xe3a14b,0x656c77];
    let remaining = t?.count ? Math.round(16*(t.count-t.bags)/t.count) : 0;
    for (const [lead, cart] of [[tractor, first], [first, second]]) {
      beam(yellow, local(lead, lead === tractor ? -1.16 : -1.46, 0, .5), local(cart, 2.03, 0, .45), .085, .09);
      // A clear opening on the aircraft side. Cargo leaves with the train.
      for (let i=0;i<8 && remaining>0;i++,remaining--){
        const d=(i%4-1.5)*.603, y=.913+Math.floor(i/4)*.416;
        box(palette[(i+(lead===tractor?0:2))%6],local(cart,d,.267,y),.699,.378,.564,cart.h);
        box(dark,local(cart,d,.267,y+.21),.211,.053,.054,cart.h);
        box(bright,local(cart,d-.13,.267,y),.719,.382,.032,cart.h);
      }
    }
    const unfold = ease((k - .78) / .22);
    if (!unfold) return;
    const a = local(first, 0, -.74, .789);
    const b = lerp(a, local(nose, ...hold), unfold);
    const span = a.distanceTo(b);
    beam(dark, a, b, 1, .17);
    for (const side of [-.52, .52]) {
      const edge = q => local({ ...q, h: nose.h }, side, 0, .06);
      beam(steel, edge(a), edge(b), .07, .19);
    }
    const pivot = lerp(a, b, .67);
    beam(steel, raised(a, -.22), raised(pivot, -.14), .09, .09);
    beam(steel, raised(a, -.22), a, .12, .12);
    for (let i = 1; i <= Math.floor(span / .27); i++)
      box(steel, raised(lerp(a, b, i * .27 / span), .09), .054, .034, .92, nose.h);
    if (t?.phase === 'loading' || t?.phase === 'unloading') {
      for (const [i, color] of [0xb14936, 0x205288, 0xe48336].entries()) {
        const f = (t.progress * 4 + i / 3) % 1;
        const bag = lerp(a, b, t.phase === 'loading' ? f : 1 - f);
        box(color, raised(bag, .31), .58, .38, .66, nose.h);
        box(dark, raised(bag, .53), .08, .06, .25, nose.h);
      }
    }
  }

  function tanker(p, nose, fuel, k) {
    const socket = local(p, -3.65, -1.18, 1.28);
    box(steel, socket, .21, .56, .75, p.h);
    box(yellow, local(p, 3.5, .48, 3.25), .22, .21, .22, p.h);
    for (const s of [-1, 1]) {
      box(white, local(p, 4.71, .94 * s, .84), .24, .18, .055, p.h);
      box(0xc63824, local(p, -4.42, .95 * s, .87), .24, .19, .07, p.h);
      box(steel, local(p, -.62, .44 * s, 2.96), .045, .06, 5.4, p.h);
    }
    for (const d of [-2.4, -.62, 1.1]) box(steel, local(p, d, 0, 2.99), .69, .09, .69, p.h);
    const reach = ease((k - .76) / .24);
    if (!reach) return;
    const port = local(nose, ...fuel), end = lerp(socket, port, reach);
    // Pay out the flexible line before raising the coupling to the wing.
    const path = new THREE.CubicBezierCurve3(socket,
      lerp(socket, local(p, -4, -2.35, .42), reach),
      lerp(socket, raised(port, -2.8), reach), end);
    let prev = socket;
    for (let i = 1; i <= 16; i++) {
      const next = path.getPoint(i / 16);
      tubes.beam(i === 1 || i === 16 ? yellow : dark, prev, next, .13, .13);
      prev = next;
    }
    tubes.beam(steel, raised(end, -.18), raised(end, .09), .199, .199);
    tubes.beam(yellow, end, raised(end, .082), .29, .29);
    tubes.beam(dark, raised(end,.082),raised(end,.18),.331,.331);
  }

  function drawbar(p, axis, axle, k) {
    for (const s of [-1, 1]) {
      box(white, local(p, 3.03, 1.23 * s, .93), .27, .18, .08, p.h);
      box(0xb52616, local(p, -3.03, 1.23 * s, .91), .24, .15, .08, p.h);

    }
    if (!k || !axis) return;
    const a = local(p, 3.12, 0, .6);
    const b = lerp(a, ground(axis, axle), k);
    tubes.beam(yellow, a, b, .16, .16);
    const fork = { ...b, h: axis.h };
    for (const s of [-1, 1]) {
      const tip = local(fork, 0, s * .29 * k, 0);
      beam(steel, lerp(a, b, .72), tip, .08, .09);
      box(yellow, tip, .14, .17, .2, axis.h);
    }
  }

  return {
    begin() { parts.reset(); tubes.reset(); },
    finish() { parts.finish(); tubes.finish(); },
    dispose() { parts.dispose(); tubes.dispose(); },
    marshal, stairs, bridge, train, tanker, drawbar,
  };
}
