import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide, Raycaster, Vector3 } from 'three';
import { crewHand, crewSleeve, crewUpperArm, LOOKS } from '../crew/kit.mjs';

// The Gökyüzü display pilot wears an indigo flight suit and sand-coloured webbing.
// Everything here is decorative. The body stays with the interior; hands and arms are those of every cockpit (../crew/kit.mjs)
// in this pilot's colours, and the forearms follow the animated grips.
const suit = '#394d63', seam = '#192836', highlight = '#62778a', panel = '#465d74';
const webbing = '#907759', thread = '#baa688', leather = '#272e37', nickel = '#8b918d';
const sides = [-1, 1], tau = Math.PI * 2;
// Joints at rest, and where the hands hold: the middle of the grip and of the throttle's head (hand.mjs explains the frames).
const ARM = {
  L: { side: -1, grip: 'throttle', control: 'cockpit_throttle', at: [-.405, .925, -4.10], elbow: [-.312, .835, -3.742], shoulder: [-.258, .930, -3.500] },
  R: { side: 1, grip: 'stick', control: 'cockpit_stick', at: [.382, .902, -4.142], turn: [0, -.42, 0], elbow: [.352, .846, -3.745], shoulder: [.258, .930, -3.500] },
};
const look = { ...LOOKS.flight, suit, trim: '#2f4256', dark: seam,
  hand: Object.fromEntries(Object.entries({ back: '#3d434b', palm: '#2a2e35', cuff: '#2b333d' }).map(([k, c]) => [k, new Color(c).toArray()])) };

// A compact surface for folded clothing. Sections are horizontal where the
// garment climbs the torso and perpendicular to -Z along the legs and arms.
function garment(a, node, stations, color, upright = false, steps = 14) {
  function point(u, j, dr = 0) {
    const [x, y, z, width, depth, fold] = stations[j];
    const t = tau * u;
    const rib = 1 + fold * Math.cos(4 * t + 1.2 * j);
    const px = (width + dr) * rib * Math.cos(t);
    const py = (depth + dr) * rib * Math.sin(t);
    const sag = fold * .082 * Math.sin(3 * t + .53 * j);
    return upright ? [x + px, y + sag, z + py] : [x + px, y + py, z + sag];
  }
  a.grid(node, 'cloth', color, steps, stations.length - 1,
    (u, v, i, j) => point(u, j), { reverse: true, wrapU: true });
  return point;
}

function stitch(a, node, color, points, r = .0018) {
  for (let j = 1; j < points.length; ++j) {
    a.rod(node, 'cloth', color, points[j-1], points[j], r, { sides: 4, open: true });
  }
}
function pathAt(stations, point, angle) {
  return stations.map((_, j) => point(angle, j, .001));
}
function welt(point, j, steps = 14) {
  return Array.from({ length: steps + 1 }, (_, i) => point(i / steps, j, .001));
}

// Ribbons sit on top of the shoulders or across the lap. The stitched edges
// turn with each fold and the central weave catches a narrow highlight.
function belt(a, line, axis, width, reverse = false) {
  const edge = (t, j) => line[j].map((v, i) => v + axis[i] * width * t + (i === 1 ? .004 * Math.cos(t*Math.PI) : 0));
  a.grid(null, 'cloth', webbing, 4, line.length - 1, (u, v, i, j) => edge(u - .5, j), { reverse });
  for (const s of sides) {
    stitch(a, null, '#5b534a', line.map((_, j) => edge(.5*s, j)), .0022);
    stitch(a, null, thread, line.map((_, j) => edge(.434*s, j)), .00085);
  }
}

function torso(a) {
  const tunic = [
    [0,.537,-3.546,.173,.118,.011], [0,.585,-3.545,.211,.13,.031],
    [0,.622,-3.548,.219,.146,.017], [0,.669,-3.549,.201,.144,.026],
    [0,.713,-3.523,.204,.154,.032], [0,.766,-3.519,.218,.16,.019],
    [0,.81,-3.516,.227,.146,.028], [0,.866,-3.511,.235,.142,.016],
    [0,.921,-3.495,.24,.137,.024], [0,.967,-3.487,.236,.122,.017],
    [0,.989,-3.481,.213,.115,.021], [0,1.01,-3.48,.175,.1,.014],
    [0,1.022,-3.476,.141,.095,.012], [0,1.035,-3.472,.109,.086,.012],
    [0,1.054,-3.472,.106,.084,.025], [0,1.065,-3.468,.115,.091,.031],
    [0,1.072,-3.466,.108,.083,.015], [0,1.074,-3.465,.092,.068,.004],
    [0,1.088,-3.464,.083,.062,.009], [0,1.095,-3.462,.049,.039,.012],
    [0,1.096,-3.462,.001,.001,0],
  ];
  const point = garment(a, null, tunic, ([,y]) => y < 1.013 ? suit : y < 1.07 ? seam : '#101821', true, 16);
  stitch(a, null, '#4e6379', welt(point, 15, 16), .0032);
  stitch(a, null, seam, pathAt(tunic.slice(0,14),point,.75), .0051);
  for (const s of sides) {
    const p = (x,y,z) => [s*x,y,z];
    const jacket = [p(.161,1.022,-3.391), p(.159,1.03,-3.451), p(.155,1.025,-3.51),
      p(.148,1.007,-3.565), p(.141,.969,-3.602), p(.13,.916,-3.63), p(.107,.82,-3.666),
      p(.09,.757,-3.693), p(.066,.719,-3.734)];
    belt(a,jacket,[1,-.25*s,.25*s],.061);
    const lap = [p(.244,.605,-3.675), p(.218,.685,-3.681), p(.18,.704,-3.701),
      p(.117,.708,-3.724), p(.071,.706,-3.741), p(.029,.705,-3.752)];
    belt(a,lap,[0,0,1],.053,s>0);
    a.box(null,'metal',nickel,p(.143,.98,-3.597),[.073,.045,.021],{radius:.004,rotation:[.485,0,-s*.226]});
    a.box(null,'cloth','#615b49',p(.143,.984,-3.607),[.05,.029,.009],{rotation:[.485,0,-s*.226]});
    a.rod(null,'metal','#60676e',p(.107,.987,-3.606),p(.179,.974,-3.615),.004,{sides:8});
    a.box(null,'metal',nickel,p(.082,.716,-3.73),[.063,.016,.051],{rotation:[.31,-s*.073,0]});
    a.box(null,'soft','#282c30',p(.082,.725,-3.729),[.049,.005,.025],{rotation:[.31,-s*.073,0]});
  }
  a.box(null,'soft','#141c25',[0,.696,-3.752],[.117,.04,.084],{radius:.011});
  a.rod(null,'metal','#6c7372',[0,.714,-3.752],[0,.733,-3.752],.032,{sides:10});
  a.rod(null,'soft','#32313a',[0,.731,-3.752],[0,.735,-3.752],.026,{sides:14});
  a.box(null,'metal','#b5b1a7',[0,.736,-3.752],[.042,.005,.011],{rotation:[0,-.32,0]});
  for (const x of [-.043,.043]) for (const z of [-3.78,-3.724]) {
    a.rod(null,'metal','#90958d',[x,.715,z],[x,.718,z],.004,{sides:6});
  }
}

function leg(a, s, mark) {
  const p = (x,y,z) => [s*x,y,z];
  const leg = [
    [.107,.603,-3.502,.111,.084,.017], [.111,.608,-3.591,.111,.092,.011],
    [.122,.614,-3.678,.112,.089,.022], [.129,.614,-3.711,.106,.088,.039],
    [.14,.609,-3.766,.099,.091,.012], [.146,.611,-3.819,.105,.093,.025],
    [.149,.611,-3.858,.097,.087,.041], [.152,.611,-3.902,.097,.095,.017],
    [.155,.607,-3.94,.102,.089,.046], [.158,.603,-3.962,.091,.084,.057],
    [.162,.604,-3.984,.098,.085,.019], [.163,.606,-4.022,.093,.083,.031],
    [.164,.597,-4.057,.079,.071,.022], [.165,.585,-4.087,.046,.042,.013],
    [.165,.583,-4.102,.002,.002,.006],
  ].map(([x,...q]) => [s*x,...q]);
  const pt = garment(a, null, leg, ([,,z]) => z < -3.983 ? '#304358' : suit);
  stitch(a, null, seam, pathAt(leg, pt, s < 0 ? 6/14 : 1/14));
  stitch(a, null, highlight, welt(pt, 10), .0022);
  const ankle = p(.151,.32,-4.331);
  a.rod(null,'cloth',suit,ankle,p(.165,.597,-4.015),.063,{endRadius:.087,sides:11});
  for (let i=0;i<3;++i) {
    a.rod(null,'cloth',i===1 ? seam : panel,p(.154,.379+i*.022,-4.264+i*.022),
      p(.155,.399+i*.022,-4.244+i*.022),.072+i*.001,{sides:11,endRadius:.078,open:true});
  }
  a.ellipsoid(null,'soft',leather,p(.151,.34,-4.36),[.059,.102,.075],{rotation:[-.28,0,0],sides:10,rings:6});
  a.ellipsoid(null,'soft','#121821',p(.151,.346,-4.41),[.063,.113,.018],{rotation:[-.33,0,0],sides:10,rings:5});
  a.box(null,'cloth','#293b51',p(.15,.704,-3.852),[.148,.038,.163],{radius:.018});
  a.box(null,'cloth',panel,p(.15,.726,-3.864),[.134,.016,.098],{radius:.008});
  a.box(null,'cloth',seam,p(.15,.733,-3.813),[.127,.012,.009]);
  a.box(null,'metal',nickel,p(.1,.741,-3.811),[.014,.007,.033],{rotation:[0,.24*s,0]});
  a.box(null,'soft',seam,p(.102,.746,-3.809),[.006,.003,.015],{rotation:[0,.24*s,0]});
  if (s < 0) {
    mark(a,[p(.211,.735,-3.91),p(.089,.735,-3.91),p(.089,.735,-3.827),p(.211,.735,-3.827)]);
  } else {
    a.rod(null,'metal','#b69971',p(.158,.741,-3.92),p(.158,.741,-3.832),.0055,{sides:8});
    a.box(null,'cloth',seam,p(.158,.746,-3.86),[.045,.011,.024],{radius:.005});
  }
}
// What is sewn on a sleeve lies on the cloth as it is drawn: points are found by looking at it from outside, square to the
// line of the arm. `draw` makes the cloth; returns (angle, metres from `from`) → point. Angle 0 is up, a quarter is outboard.
function sewnOn(a, name, from, to, side, draw) {
  const had = name ? undefined : a.root.groups.get('crew'), p = had?.p.length || 0, n = had?.i.length || 0;
  draw();
  const node = name ? a.nodes.get(name) : a.root, group = node.groups.get('crew'), pivot = new Vector3(...node.pivot), geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(group.p.slice(p), 3));
  geometry.setIndex(group.i.slice(n).map(i => i - p / 3));
  const cloth = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide })), ray = new Raycaster();
  const o = new Vector3(...from).sub(pivot), way = new Vector3(...to).sub(new Vector3(...from)).normalize();
  const out = new Vector3(0, 1, 0).cross(way).multiplyScalar(-side).normalize(), up = new Vector3().crossVectors(out, way).multiplyScalar(side).normalize();
  if (up.y < 0) up.negate();
  return (angle, d, lift = 0) => {
    const dir = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(out, Math.sin(angle)), axis = o.clone().addScaledVector(way, d);
    ray.set(axis.clone().addScaledVector(dir, .3), dir.clone().negate());
    const hit = ray.intersectObject(cloth)[0];
    return Object.assign((hit ? hit.point : axis).addScaledVector(dir, lift).add(pivot).toArray(), { out: dir });
  };
}
// A low ridge of two faces along the points of sewnOn: `r` high, a little wider than that to each side.
function sew(a, node, tint, points, r) {
  const at = points.map(p => new Vector3(...p));
  const across = at.map((_, i) => new Vector3().subVectors(at[Math.min(at.length - 1, i + 1)], at[Math.max(0, i - 1)]).cross(points[i].out).normalize());
  a.grid(node, 'crew', tint, 2, at.length - 1, (u, v, i, j) => at[j].clone().addScaledVector(across[j], (i - 1) * r * 1.5)
    .addScaledVector(points[j].out, i === 1 ? r : -r * .2).toArray());
}
const line = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

async function arm(a, tag) {
  const { side, grip, control, at, turn, elbow, shoulder } = ARM[tag], fold = '#273b50', dim = '#2c4058';
  const { wrist } = await crewHand(a, a.nodes.get(control), { tag, side, grip, look, at, turn, elbow, triangles: 2200 });
  const length = Math.hypot(...wrist.map((v, k) => v - elbow[k])), rise = Math.hypot(...shoulder.map((v, k) => v - elbow[k]));
  // (the file holds the forearm pointing straight ahead; the game aims it at the hand)
  const fore = sewnOn(a, 'sleeve_' + tag, elbow, [elbow[0], elbow[1], elbow[2] - length], side, () => crewSleeve(a, { tag, side, look, wrist, elbow }));
  const sleeve = a.nodes.get('sleeve_' + tag), cuff = length - .040;
  // Felled seam on the inboard side with its row of stitches, and one row round the cuff; on the left they stop at the watch.
  const end = side < 0 ? length - .087 : cuff;
  sew(a, sleeve, fold, line(16, t => fore(-.75, .03 + t * (end - .03))), .0019);
  sew(a, sleeve, dim, line(16, t => fore(-.62, .03 + t * (end - .03))), .0008);
  if (side > 0) sew(a, sleeve, dim, line(16, t => fore(t * tau, cuff - .006)), .0008);
  const over = sewnOn(a, null, elbow, shoulder, side, () => crewUpperArm(a, a.root, { side, look, elbow, shoulder }));
  sew(a, null, fold, line(16, t => over(-.55, .02 + t * (rise - .03))), .0020);
  sew(a, null, dim, line(16, t => over(-.44, .02 + t * (rise - .03))), .0008);
  for (const [d, r, tint] of [[rise - .030, .0024, fold], [rise - .038, .0008, dim], [.030, .0008, dim]]) sew(a, null, tint, line(16, t => over(t * tau, d)), r);
  // Zipped pocket on the arm: welt, zip and its puller.
  const edge = [[-.10, .085], [.62, .085], [.62, .185], [-.10, .185], [-.10, .085]];
  for (let i = 1; i < 5; i++) sew(a, null, dim, line(5, t => over(edge[i - 1][0] + (edge[i][0] - edge[i - 1][0]) * t, edge[i - 1][1] + (edge[i][1] - edge[i - 1][1]) * t)), .0009);
  sew(a, null, seam, line(8, t => over(.02 + .46 * t, .098 + .072 * t)), .0030);
  sew(a, null, '#8a7a5e', line(8, t => over(.02 + .46 * t, .098 + .072 * t, .0022)), .0011);
  a.ellipsoid(null, 'crew', '#a89468', over(.49, .171, .003), [.0036, .0026, .0062], { sides: 6, rings: 4 });
}

export async function pilot(a, mark) {
  torso(a);
  for (const s of sides) leg(a, s, mark);
  for (const tag of ['L', 'R']) await arm(a, tag);
}
