// Airport metadata uses local metres and a nose-wheel stop, heading clockwise from -Z.
// Keep a private reservation list: meta.stands also drives static props and the worker's colliders.
export function atStand({ x, z, h }, along, right = 0) {
  const a = h * Math.PI / 180;
  return { x: x + Math.sin(a) * along + Math.cos(a) * right, z: z - Math.cos(a) * along + Math.sin(a) * right };
}

const wide = (s) => s.cls === 'wide' || s.cls === 'cargo_wide';
const valid = (s) => [s.x, s.z, s.h].every(Number.isFinite);

// A conservative oriented rectangle swept straight back from the stop. Include the whole
// span even where a neighbour's narrow fuselage could squeeze past the wing.
function footprint(s, front, aft, span) {
  const a = s.h * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a);
  return { ...atStand(s, (front - aft) / 2), f: [sin, -cos], r: [cos, sin], l: (front + aft) / 2, w: span / 2 };
}

function parked(s) {
  // Enclose the parked boxes in world-sf/airports_props.js, including the nose overhang.
  // Split the widebody at the wing: at angled stands (e.g. KSFO A12 beside A15)
  // the wingtips are well behind the nose. Negative front = starts aft of the stop.
  if (wide(s)) return [footprint(s, 7, 57, 7), footprint(s, -9, 57, 24), footprint(s, -13, 36, 61)];
  if (s.cls === 'transport') return footprint(s, 6, 25, 41);
  return footprint(s, 9, 35, 36);
}

function radius(p, x, z) {
  return p.l * Math.abs(x * p.f[0] + z * p.f[1]) + p.w * Math.abs(x * p.r[0] + z * p.r[1]);
}

function overlaps(a, b) {
  return [a.f, a.r, b.f, b.r].every(([x, z]) =>
    Math.abs((a.x - b.x) * x + (a.z - b.z) * z) < radius(a, x, z) + radius(b, x, z) + 2);
}

// World charts contain taxilanes into neighbouring occupied rows too. Remove
// only the intervals under a parked footprint plus the moving wing, before
// searching the graph. Keep every aircraft and its live collider in place.
export function openTaxiPaths(meta, paths, toLocal, span = 65) {
  const occupied = (meta.stands || []).filter(s => s.occ && valid(s)).flatMap(parked);
  if (!occupied.length) return paths;
  const [ox, oz] = meta.origin;
  const result = [];
  for (const line of paths) {
    if (line.length < 2) continue;
    let a = toLocal(line[0]), piece = [], clipped = false;
    const finish = () => {
      if (piece.length > 1 && !line.apronExit) result.push(piece);
      piece = [];
    };
    for (let i = 1; i < line.length; i++) {
      const b = toLocal(line[i]), len = Math.hypot(b.x-a.x,b.z-a.z);
      if (len < .01) { a = b; continue; }
      const u = (b.x-a.x)/len, v = (b.z-a.z)/len;
      const cuts = [];
      for (const box of occupied) {
        const dx = box.x + ox - a.x, dz = box.z + oz - a.z;
        if (Math.abs(dx*v-dz*u) > span/2 + radius(box,v,-u) + 2) continue;
        const d = dx*u + dz*v, w = radius(box,u,v) + 2;
        if (d+w > 0 && d-w < len) cuts.push([d-w,d+w]);
      }
      // Project cuts back onto the world line. Keep true corners unchanged
      // so neither a shortcut nor a new junction is introduced by rounding.
      const p = line[i-1], q = line[i];
      const at = d => d===0 ? p : d===len ? q : {x:p.x+(q.x-p.x)*d/len,z:p.z+(q.z-p.z)*d/len};
      const trace = (start,end) => {
        if (!piece.length) piece.push(at(start));
        piece.push(at(end));
      };
      let start = 0;
      for (const [left,right] of cuts.sort(([a],[b]) => a-b)) {
        if (start < left) trace(start,left);
        clipped = true;
        finish();
        start = Math.max(start,right);
      }
      if (start < len) trace(start,len);
      a = b;
    }
    // An unsurveyed connector must remain clear over its entire length.
    if (clipped) finish();
    else result.push(line);
  }
  return result;
}

// The stand generator may leave an anonymous aircraft exactly on the painted
// taxi centre line behind a named gate. Set up the fleet once, before either
// props or their colliders exist. Only use an existing, unoccupied remote bay.
function assignRemoteParking(meta, stop, survey) {
  const [ox,oz] = meta.origin;
  const stands = meta.stands;
  const remote = s => s.cls === 'narrow' && !s.jb && !s.ref && valid(s);
  const centre = s => atStand({...s,x:s.x+ox,z:s.z+oz},-13);
  const distance = p => Math.hypot(p.x-stop.x,p.z-stop.z);
  const nearby = stands.filter(s=>remote(s) && s.occ && distance(centre(s))<240);
  // At Istanbul these four mapped parking positions have two entry
  // branches. The regional importer also treated the join as a stop.
  // OSM ways 848619949, 848619947, 979902790 and 979902794 continue
  // east to the real nose marks. If the real mark already has a plane,
  // try measured bays 401/F7L (OSM ways 1324700262/1324700596).
  const forks = meta.icao==='LTFM' ? ['K50','K52','K55','K57'] : [];
  if (!nearby.length && !forks.length) return;
  const lines = survey();
  function onLane(s, margin) {
    const c = centre(s);
    for (const line of lines) for (let i=1;i<line.length;i++) {
      const a=line[i-1],b=line[i],x=b.x-a.x,z=b.z-a.z;
      const t=Math.max(0,Math.min(1,((c.x-a.x)*x+(c.z-a.z)*z)/(x*x+z*z||1)));
      if (Math.hypot(c.x-a.x-x*t,c.z-a.z-z*t)<margin) return true;
    }
    return false;
  }
  function reassign(from, bays) {
    const occupied = stands.filter(s=>s.occ && valid(s)).flatMap(parked);
    const to = bays.find(s=>{
      if (s.occ!==false || distance(centre(s))<240) return false;
      const box = parked(s);
      // 65 m moving wing, 36 m parked wing and room for drift. The route
      // planner still tests the full, rotated boxes on all affected lanes.
      return !occupied.some(other=>overlaps(other,box)) && !onLane(s,55);
    });
    if (!to) return;
    stands[stands.indexOf(from)] = {...from,occ:false};
    stands[stands.indexOf(to)] = {...to,occ:true};
  }
  for (const from of nearby) {
    if (onLane(from,3)) reassign(from,stands.filter(remote));
  }
  const named = s => valid(s) && !s.jb && (s.cls==='remote'||s.cls==='narrow');
  // Only use the full southbound stand at 401. Its northern stub is
  // a second entrance, just like the short entrance to the K stands.
  const overflow = s => named(s) && (s.ref==='F7L' || (s.ref==='401' && !onLane(s,90)));
  for (const ref of forks) {
    const source=stands.find(s=>s.ref===ref && s.occ && named(s) && onLane(s,35));
    if (!source) continue;
    const mark=stands.find(s=>s.ref===ref && s.x>source.x+90 && named(s) && !onLane(s,90));
    if (!mark) continue;
    reassign(source,mark.occ ? stands.filter(overflow) : [mark]);
  }
}

// DHMİ AD 2 LTBJ PRKG (19 MAR 26) and PRKG-A (24 DEC 26).
// Six anonymous B737-sized props in the İzmir bake sit at the entrance
// to the parking lines, in one case on taxiway E itself. The published
// nose stops 8–13 are on the opposite, east-facing side of that apron.
// Pairs are (imported mark, published stop), in the native mesh's metres.
const izmirRow=[
  [-313.15,158.26,-246.43,142.01],
  [-404.30,-144.24,-256.21,102.27],
  [-417.21,-200.41,-265.51,62.22],
  [-340.18,37.50,-275.05,22.48],
  [-349.87,-1.49,-284.59,-17.57],
  [-406.13,-85.71,-294.13,-57.32],
];
function alignIzmirStands(stands) {
  if (stands.some(s=>Number(s.ref)>=8 && Number(s.ref)<=13)) return;
  const plans=new Map();
  for (const [i,[u,v,x,z]] of izmirRow.entries()) {
    const bay=stands.find(s=>s.occ && !s.ref && !s.jb && (s.cls==='remote'||s.cls==='narrow') &&
        Math.hypot(s.x-u,s.z-v)<.15);
    if (!bay) return;
    plans.set(bay,{...bay,ref:String(8+i),x,z,h:76.58});
  }
  // If the scenery is replaced, keep all original obstacles until the
  // new parking arrangement and positions have been surveyed together.
  const boxes=stands.filter(s=>s.occ && !plans.has(s) && valid(s)).flatMap(parked);
  for (const bay of plans.values()) {
    const box=parked(bay);
    if (boxes.some(b=>overlaps(b,box))) return;
    boxes.push(box);
  }
  for (const [before,after] of plans) stands[stands.indexOf(before)]=after;
}

// Only the mounted World scene reserves this lead-in. Both the parked
// meshes and their collision boxes are built from the returned copy.
export function reserveArrival(meta, stop, survey) {
  if (!stop || !meta.origin) return meta;
  const [ox, oz] = meta.origin;
  // The largest supported airliner is 65 m across. Its tow continues
  // another 52 m behind the tail, with the same margin as the allocator.
  const lane = footprint({ x: stop.x-ox, z: stop.z-oz, h: stop.h }, 10, 120, 66);
  const stands = (meta.stands || []).map(s => {
    if (!s.occ || !valid(s)) return s;
    const boxes = parked(s);
    const conflict = Array.isArray(boxes) ? boxes.some(b => overlaps(lane,b)) : overlaps(lane,boxes);
    return conflict ? { ...s, occ: false } : s;
  });
  if (meta.icao==='LTBJ' && Math.hypot(stop.x-ox+430.11,stop.z-oz-263.25)<2) alignIzmirStands(stands);
  if (survey) assignRemoteParking({...meta,stands},stop,survey);
  // The light pool is positioned separately from its mast. Keep both
  // outside the same reserved span, including the full pushback path.
  const clear = (x,z) => !overlaps(lane,footprint({x,z,h:0},.5,.5,1));
  const props = meta.props?.filter(p => !['floodlight','windsock'].includes(p.t) || clear(p.x,p.z));
  const floods = meta.floods?.filter(([x,z])=>clear(x,z));
  return { ...meta, stands, props, floods };
}

/** One allocator per field. reserve returns a world-space stop, or null if no safe fit.
 * The optional clear check can reject a lead-in obstructed by scenery. */
export function createStandAllocator(meta) {
  const [ox, oz] = meta.origin, stands = meta.stands || [];
  const occupied = stands.filter((s) => s.occ && valid(s)).flatMap(parked);
  const held = new Map();
  function available(box, own) {
    if (occupied.some((p) => overlaps(p, box))) return false;
    for (const [stop, other] of held) if (stop !== own && overlaps(other, box)) return false;
    return true;
  }
  return {
    reserve(spec, { from, clear, back = 0 } = {}) {
      const { span, length } = spec;
      const nose = -spec.contacts?.find((p) => p.kind === 'nose')?.position.z;
      if (![span, length, nose, back].every(Number.isFinite) || nose <= 0 || nose >= length / 2 ||
          span <= 0 || span > 65 || length > 74 || back < 0) return null;
      const needsWide = span > 36 || length > 45;
      const options = [];
      stands.forEach((s, index) => {
        if (!valid(s) || s.occ !== false || !(wide(s) || (!needsWide && ['narrow', 'remote'].includes(s.cls)))) return;
        const bridge = !!s.jb && s.cls !== 'remote' && s.cls !== 'cargo_wide';
        const stop = { x: ox + s.x, z: oz + s.z, h: s.h, nose, bridge, cls: s.cls, ref: s.ref || 'P' + (index + 1) };
        // Some wide stands have two parked cabs. Put a narrowbody's forward
        // door beside the aft cab so its wing clears both (KSFO G6).
        if (bridge) for (const j of meta.jetbridges || []) {
          if (!j.sp || Math.hypot(j.sp[0] - s.x, j.sp[1] - s.z) > 0.1) continue;
          const [x, z] = j.c.at(-1), a = s.h * Math.PI / 180;
          const aft = (z - s.z) * Math.cos(a) - (x - s.x) * Math.sin(a);
          if (!stop.cab || aft > stop.cab.aft) stop.cab = { x: x + ox, z: z + oz, aft };
        }
        if (wide(s) && !needsWide && stop.cab?.aft > 6) {
          stop.offset = Math.ceil(stop.cab.aft + 1);
          Object.assign(stop, atStand(stop, -stop.offset));
        }
        // On a second call from the stop, keep the current stand even at a remote bay.
        const centre = atStand(stop, -nose);
        const dist = from ? Math.hypot(centre.x - from.x, centre.z - from.z) : 0;
        const rank = from && dist < 5 ? -1 : bridge ? 0 : s.cls === 'remote' ? 2 : 1;
        options.push({ s, stop, rank, dist });
      });
      options.sort((a, b) => a.rank - b.rank || a.dist - b.dist);
      for (const { s, stop } of options) {
        const box = footprint(s, length / 2 - nose, length / 2 + nose + back + (stop.offset || 0), span);
        if (!available(box)) continue;
        if (clear && !clear(stop)) continue;
        held.set(stop, box);
        return stop;
      }
      return null;
    },
    // The parked fleet can be hidden by the current LOD. Recheck against metadata
    // as well as the live scene, using the pilot's actual nose-wheel pose.
    clearForTow(stop, spec, p, back) {
      if (!held.has(stop) || !valid(p) || !Number.isFinite(back) || back < 0) return false;
      const pose = { x: p.x - ox, z: p.z - oz, h: p.h };
      const half = spec.length / 2;
      return available(footprint(pose, half - stop.nose, half + stop.nose + back, spec.span), stop);
    },
    release(stop) { return held.delete(stop); },
  };
}

// The fixed passage ends where the last straight section begins.
// Match the 6% bend tolerance used by blender/airports/structures.py.
function rotunda(c) {
  const end = c.at(-1), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let i = c.length - 2, length = dist(c[i], end);
  while (i > 0) {
    length += dist(c[i], c[i - 1]);
    if (length > 1.06 * dist(c[i - 1], end)) break;
    i--;
  }
  return i;
}

// A surveyed arm describes its full sweep, not the solid in the scene.
// Reserve only bridges paired with this nose mark. Leave adjacent parking
// positions, fixed walkways and the underlying airport data untouched.
export function parkBridges(meta, stop) {
  const [ox, oz] = meta.origin;
  if (!meta.jetbridges?.length) return meta;
  const jetbridges = meta.jetbridges.map(j => {
    if (j.fixed || j.parked || !j.sp || !(j.c?.length >= 2) ||
        Math.hypot(j.sp[0]+ox-stop.x,j.sp[1]+oz-stop.z) > 1) return j;
    const k=rotunda(j.c), [rx,rz]=j.c[k], [ex,ez]=j.c.at(-1);
    // build_buildings.py docks an occupied cabin at the parked aircraft's
    // door, which can be several metres away from the OSM line endpoint.
    let x=ex,z=ez,floor=3.8,fx=ex-rx,fz=ez-rz;
    if (j.occ) {
      if (!Number.isFinite(j.sh)) return j;
      const a=j.sh*Math.PI/180, [sx,sz]=j.sp;
      fx=Math.cos(a); fz=Math.sin(a);
      const aft=(ez-sz)*fx-(ex-sx)*fz;
      const [back,right,height]=j.wide ? (aft<8 ? [1.8,-5.45,4.9] : [14,-5.55,5.1]) : [1.5,-4.4,3.4];
      ({x,z}=atStand({x:sx,z:sz,h:j.sh},-back,right));
      floor=height;
    }
    const length=Math.hypot(x-rx,z-rz);
    if (!(length*.62 >= (j.occ ? 5 : 3))) return j;
    const dx=(x-rx)*.38, dz=(z-rz)*.38;
    const parked={x:x-dx,z:z-dz,floor};
    // Keep the bellows solid all the way to the end of the cuff.
    const s=2.25/Math.hypot(fx,fz);
    const c=[...j.c.slice(0,k+1),[parked.x,parked.z],[parked.x+s*fx,parked.z+s*fz]];
    // Empty arms are already retracted in the GLB. For an occupied one
    // the same displacement shortens the visible tunnel before batching.
    const retract=j.occ ? {rx,rz,dx,dz,length} : null;
    return {...j,c,occ:false,parked,retract};
  });
  return {...meta,jetbridges};
}

// The unoccupied bridge model stops 62% along the last straight arm
// (blender/airports/structures.py). Start the moving section inside that cab.
export function cabPosition(meta, stop) {
  if (!stop.cab) return null;
  const [ox, oz] = meta.origin;
  const j = meta.jetbridges?.find(({ c, fixed, occ }) => !fixed && !occ && c?.length >= 2 &&
    c.at(-1)[0] + ox === stop.cab.x && c.at(-1)[1] + oz === stop.cab.z);
  if (!j) return null;
  if (j.parked) return { x: ox+j.parked.x, z: oz+j.parked.z, floor: j.parked.floor };
  const c = j.c, end = c.at(-1), i = rotunda(c);
  // structures.jetbridge stops at the rotunda for a short retracted arm.
  // There is no wheeled head to extend from in that case.
  if (!(Math.hypot(c[i][0]-end[0], c[i][1]-end[1]) * .62 >= 3)) return null;
  return { x: ox + c[i][0] * 0.38 + end[0] * 0.62, z: oz + c[i][1] * 0.38 + end[1] * 0.62 };
}

// Match the surveyed nose stop to the arms built into the terminal.
// An unrelated gate across the apron is never a valid anchor.
export function arrivalCab(meta, stop) {
  const [ox,oz] = meta.origin;
  const door = atStand(stop,1.24,-3.2);
  const angle = stop.h * Math.PI / 180;
  let closest = null, reach = 32;
  for (const j of meta.jetbridges || []) {
    if (j.fixed || j.occ || !j.sp || !j.c?.length) continue;
    if (Math.hypot(j.sp[0]+ox-stop.x,j.sp[1]+oz-stop.z)>8) continue;
    const [u,v] = j.c.at(-1);
    const cab = cabPosition(meta,{cab:{x:u+ox,z:v+oz}});
    if (!cab) continue;
    const dx = cab.x-door.x, dz = cab.z-door.z;
    const side = dx*Math.cos(angle)+dz*Math.sin(angle);
    const length = Math.hypot(dx,dz);
    if (side < -1 && length < reach) { closest = cab; reach = length; }
  }
  return closest;
}
