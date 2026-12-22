import * as THREE from 'three';
import { gripPoint, onGrip } from './side-stick.mjs';

// The Gökyüzü display pilot wears an indigo flight suit and sand-coloured webbing.
// Everything here is decorative. The body stays with the interior and the
// forearms follow the existing animated game grips through two rigid pivots.
const suit = '#394d63', seam = '#192836', highlight = '#62778a', panel = '#465d74';
const webbing = '#907759', thread = '#baa688', leather = '#272e37', nickel = '#8b918d';
const sides = [-1, 1], tau = Math.PI * 2;
const cuff = [.061, .817, -4.111]; // of the right glove, where it is drawn (side-stick.mjs moves it to the console)
const elbows = { L: [-.299, .833, -3.729], R: [.345, .846, -3.722] };
const wrists = { L: [-.393, .932, -4.038], R: gripPoint(cuff) };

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

// A sleeve along a bent path: rings stand square to the path, so a bend neither flattens nor tears it.
// Stations hold a centre and two half widths. `fold(angle, row)` scales a ring where the cloth bunches.
function loft(stations, fold) {
  const at = stations.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const frames = at.map((p, j) => {
    const t = at[Math.min(at.length - 1, j + 1)].clone().sub(at[Math.max(0, j - 1)]).normalize();
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), t).normalize();
    return [side, new THREE.Vector3().crossVectors(t, side)];
  });
  return {
    rows: stations.length,
    point(u, j, lift = 0) {
      const t = tau * u, k = fold(t, j), [side, up] = frames[j], [, , , w, h] = stations[j];
      return at[j].clone().addScaledVector(side, -(w + lift) * k * Math.cos(t)).addScaledVector(up, (h + lift) * k * Math.sin(t)).toArray();
    },
  };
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
// The shared flight rig aligns the -Z axis of each forearm to a wrist
// parented beneath the matching grip. Each arm is drawn at its actual length,
// so there is no gap at the glove when the grip moves.
function arm(a, side, grip) {
  const left = side === 'L', s = left ? -1 : 1;
  const elbow = elbows[side], wrist = wrists[side];
  const p = (x, y, z) => [elbow[0] + x * s, elbow[1] + y, elbow[2] - z];
  const tube = a.node('sleeve_' + side, elbow);
  a.node('wrist_' + side, wrist, grip);
  const length = Math.hypot(...elbow.map((v, i) => wrist[i] - v));
  // The upper arm follows the bend: it starts over the end of the forearm and rises to the shoulder.
  const fore = wrist.map((v, i) => (v - elbow[i]) / length), at = d => elbow.map((v, i) => v + fore[i] * d);
  const upper = loft([
    [...at(.052), .062, .064], [...at(.046), .078, .080], [...at(.012), .084, .086], [...p(-.012, .024, -.034), .088, .094],
    [...p(-.026, .054, -.078), .089, .099], [.243*s, .915, -3.60, .089, .102], [.234*s, .948, -3.548, .086, .098],
    [.221*s, .974, -3.514, .080, .088], [.202*s, .994, -3.500, .066, .070], [.178*s, 1.006, -3.497, .034, .038], [.163*s, 1.012, -3.497, .002, .002],
  ], (t, j) => 1 + (j < 6 ? .045 : .02) * Math.sin(3 * t + 2.4 * j) + (j > 1 && j < 5 ? .035 * Math.cos(j * Math.PI) * Math.max(0, Math.sin(t)) : 0));
  a.grid(null, 'cloth', (q, i) => i < 22 ? seam : (Math.floor(i / 21) % 2 && i < 21 * 6 ? '#33465a' : suit), 20, upper.rows - 1, (u, v, i, j) => upper.point(u, j), { reverse: true, wrapU: true });
  stitch(a, null, seam, Array.from({ length: 21 }, (_, i) => upper.point(i / 20, 6, .001)), .0027);
  stitch(a, null, highlight, Array.from({ length: upper.rows - 2 }, (_, j) => upper.point(left ? .64 : .86, j + 1, .001)));
  const jacket = [
    [-.04, .057, .06, .015], [.074, .071, .073, .019], [.169, .076, .076, .029],
    [.219, .071, .067, .034], [.274, .072, .073, .047], [.355, .069, .065, .013],
    [.478, .064, .065, .024], [.564, .061, .06, .041], [.617, .064, .064, .023],
    [.729, .056, .052, .025], [.77, .057, .056, .011], [.80, .052, .052, .012],
  ].map(([d,...rest]) => [...p(0,0,d*length),...rest]);
  const sleeve = garment(a, tube, jacket, (p,i) =>
    i < 3 * 15 ? '#324458' : i < 5 * 15 ? '#3b5064' : panel);
  stitch(a,tube,'#314357',welt(sleeve,2),.0022);
  stitch(a,tube,seam,pathAt(jacket,sleeve,left ? 2/14 : 5/14),.0028);
  stitch(a,tube,highlight,pathAt(jacket,sleeve,3/14),.0012);
  stitch(a,tube,seam,welt(sleeve,8),.0018);
  const band = (t0,t1,r0,r1,tint) => a.rod(tube,'cloth',tint,p(0,0,length*t0),p(0,0,length*t1),
    r0,{sides:14, endRadius:r1});
  band(.773,.85,.059,.055,'#243341');
  band(.849,.91,.056,.055,leather);
  band(.906,.932,.056,.053,'#46525e');
  band(.929,1.024,.053,.041,'#262f39');
  if (left) {
    const watch = y => p(.011,y,.806*length);
    a.rod(tube,'cloth',leather,watch(.047),watch(.067),.034,{sides:16});
    a.rod(tube,'cloth','#8b979f',watch(.066),watch(.071),.031,{sides:20});
    a.rod(tube,'cloth','#132131',watch(.07),watch(.073),.027,{sides:18});
    for(let i=0;i<12;++i) {
      const t = tau*i/12, at = r => p(.011+r*Math.sin(t),.073,.806*length+r*Math.cos(t));
      a.rod(tube,'cloth','#b7c4bf',at(i%3?.022:.019),at(.025),.00125,{sides:4,open:true});
    }
    a.rod(tube,'cloth','#dfb573',watch(.074),p(-.005,.074,.806*length+.012),.0014,{sides:5});
    a.rod(tube,'cloth','#96cac8',watch(.074),p(.016,.074,.806*length+.012),.0016,{sides:5});
  } else {
    a.box(tube,'cloth','#1f2d38',p(.008,.055,length*.824),[.05,.012,.043],{radius:.005});
    for (let j = 0; j < 3; ++j) {
      a.box(tube,'cloth',j===0?'#b9a06a':'#7e8683',p(.008,.062,length*.824+.009*(j-1)),[.032,.002,.004]);
    }
  }
}

const gloveSkin = '#484c53', palm = '#262c36', dark = '#1a222d';

function glove(a, grip) {
  const pad = (c,p,sz,rot=[0,0,0]) => a.ellipsoid(grip,'soft',c,p,sz,{rotation:rot,sides:18,rings:12});
  const finger = (points,r) => {
    a.cable(grip,'soft',gloveSkin,points,r,{steps:14,sides:10});
    a.ellipsoid(grip,'soft',palm,points.at(-1),[r,r,r],{sides:10,rings:7});
    a.ellipsoid(grip,'soft','#40444c',points[1],[r*1.12,r*1.06,r*1.13],{sides:10,rings:7});
  };
  return { pad, finger };
}

function rightHand(a) {
  const grip = a.nodes.get('cockpit_stick');
  arm(a,'R',grip);
  onGrip(a, () => rightGlove(a, grip));
}

function rightGlove(a, grip) {
  const { pad, finger } = glove(a,grip);
  pad(palm,cuff,[.039,.042,.044]);
  pad(gloveSkin,[.041,.815,-4.149],[.038,.047,.046],[.09,.28,.21]);
  pad('#373f4c',[.059,.821,-4.148],[.023,.036,.044],[.21,.17,.25]);
  for (let i=0; i<4; ++i) {
    const y=.847-.0195*i, k=i===3?.004:0;
    finger([[.052,y,-4.164],[.032,y,-4.185+k],[.011,y,-4.19+k],
      [-.012+k,y-.001,-4.187],[-.027+k,y-.005,-4.168]], .0101-k*.28);
  }
  // A reinforced curved thumb rests below the raised amber cap.
  finger([[.047,.826,-4.127],[.033,.836,-4.119],[.014,.844,-4.118],
    [.001,.855,-4.121],[-.013,.86,-4.127],[-.021,.857,-4.135]],.0144);
  a.ellipsoid(grip,'soft','#363c48',[.015,.852,-4.111],[.011,.008,.018],
    { sides: 9, rings: 5, rotation: [.14,-.139,.31] });
  for (let i=0;i<3;i++) {
    const y=.842-i*.014;
    a.cable(grip,'soft',i===2?'#8d8672':'#666f76',[[.049,y,-4.175],[.072,y,-4.162],
      [.079,y,-4.14],[.063,y,-4.119]],.0024,{sides:5,steps:5});
  }
  a.cable(grip,'soft',dark,[[.061,.851,-4.128],[.079,.835,-4.146],
    [.079,.804,-4.144],[.06,.786,-4.147]],.003,{sides:5,steps:7});
}

function leftHand(a) {
  const grip = a.nodes.get('cockpit_throttle');
  arm(a,'L',grip);
  const { pad, finger } = glove(a,grip);
  pad(palm,wrists.L,[.043,.04,.045]);
  pad(gloveSkin,[-.399,.955,-4.091],[.054,.033,.054],[-.135,-.153,.11]);
  pad('#323c49',[-.4,.973,-4.087],[.047,.02,.041],[-.17,0,0]);
  for (let i=0;i<4;++i) {
    const x=-.432+i*.021, k=i===0?.012:i===1?.005:0;
    finger([[x,.965,-4.103],[x,.968,-4.129],[x,.955,-4.151+k],
      [x+.002,.928,-4.159+k],[x+.007,.907,-4.142+k]], i===0?.0098:.011);
  }
  finger([[-.376,.952,-4.075],[-.353,.936,-4.095],[-.349,.916,-4.117],[-.36,.898,-4.123]],.014);
  for (let i=0;i<4;++i) {
    const x=-.432+i*.021, y=.983 - Math.abs(i - 1.6)*.006;
    a.ellipsoid(grip,'soft','#282f38',[x,y,-4.123],[.0102,.0079,.014],
      {sides:8,rings:4,rotation:[-.39,0,0]});
    a.rod(grip,'soft','#868276',[x-.005,y+.007,-4.12],[x+.005,y+.007,-4.12],.0019,{sides:5});
  }
  for (let i=0;i<3;++i) {
    const z=-4.104+i*.013, y=.994-Math.abs(i-1)*.002;
    a.cable(grip,'soft',i===2?'#8d8672':'#59636c',[[-.44,.97,z],[-.421,y,z-.004],
      [-.399,y+.002,z],[-.382,y,z],[-.361,.969,z+.005]],.0028,{sides:5,steps:9});
  }
}

export function pilot(a, mark) {
  torso(a);
  for (const s of sides) leg(a,s,mark);
  leftHand(a);
  rightHand(a);
}
