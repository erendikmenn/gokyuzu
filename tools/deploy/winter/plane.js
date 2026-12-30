// Local axes: the propeller points along +Z. One unit is about a cowl radius.
import * as T from 'three';
import { finish, garland } from './light.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const pi = Math.PI;
const point = ([x,y,z]) => new T.Vector3(x,y,z);
const paint = (color, roughness = .56, metalness = 0) => finish(new T.MeshStandardMaterial({ color, roughness, metalness }));
const red = paint(0xe80918,.265,.2), wine = paint(0x690d1a), gold = paint(0xffbb31,.195,.64);
const ivory = paint(0xfff2ce,.34,.04), coal = paint(0x17182a,.52), rubber = paint(0x1c1b27,.72);
const leather = paint(0x52263a), steel = paint(0x4c5262,.34,.62), silver = paint(0xe1e6ef,.3,.6);
const cherry = paint(0xe10518,.82), snow = paint(0xfffaf2,.85), fur = paint(0xc16629,.74), muzzle = paint(0xffca87);
const dark = paint(0x36152a), antler = paint(0x673622,.43);
const white = new T.MeshBasicMaterial({color:0xffffff});

function add(parent, object, x=0, y=0, z=0) {
  object.position.set(x,y,z);
  parent.add(object);
  return object;
}
const group = (...args) => add(args[0],new T.Group(),...args.slice(1));
function mesh(parent, material, geometry, ...pos) {
  const m = add(parent,new T.Mesh(geometry,material),...pos);
  m.receiveShadow = m.castShadow = !material.transparent && !material.isMeshBasicMaterial;
  return m;
}
function oval(parent, mat, x,y,z, w,h=w,d=w, detail=24) {
  const o = mesh(parent,mat,new T.SphereGeometry(1,detail,detail*.67|0),x,y,z);
  o.scale.set(w,h,d);
  return o;
}
function box(parent,mat,x,y,z,w,h,d,r=.03) {
  return mesh(parent,mat,new RoundedBoxGeometry(w,h,d,3,r),x,y,z);
}
function ring(parent,mat,x,y,z,r,tube,n=48) {
  return mesh(parent,mat,new T.TorusGeometry(r,tube,10,n),x,y,z);
}
function disk(parent,mat,x,y,z,r,d,back=r,n=48) {
  const o=mesh(parent,mat,new T.CylinderGeometry(r,back,d,n),x,y,z);
  o.rotation.x=pi/2;
  return o;
}
function line(parent,mat,r,pts,cap=true) {
  const path = new T.CatmullRomCurve3(pts.map(point));
  mesh(parent,mat,new T.TubeGeometry(path,pts.length*4,r,8,false));
  if (cap) for (const p of [pts[0],pts.at(-1)]) oval(parent,mat,...p,r,r,r,12);
}
// Smooth rings with independent widths, heights and centres. Used for the airframe and the folded cap.
function loft(parent,mat,rows) {
  const n=48, pos=[], idx=[];
  const curves = [0,1,2,3,4].map(i=>new T.SplineCurve(rows.map((row,j)=>new T.Vector2(j,row[i]||0))));
  for(let j=0;j<=rows.length*3;j++) {
    const [z,w,h,y,x]=curves.map(c=>c.getPoint(j/(rows.length*3)).y);
    for(let i=0;i<n;i++) {
      const a=i*pi*2/n;
      pos.push(x+w*Math.cos(a),y+h*Math.sin(a),z);
      if (j>0) {
        const b=j*n+i, c=j*n+(i+1)%n;
        idx.push(b-n,c-n,b, b,c-n,c);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.computeVertexNormals();
  return mesh(parent,mat,geo);
}

// Batch static parts by finish, retaining separate pivots for the propeller and pilot.
function batch(root) {
  const buckets = new Map();
  root.updateMatrixWorld();
  const inverse = root.matrixWorld.clone().invert();
  root.traverse(m=>{
    if (!m.isMesh || m.material.transparent || m.material.map) return;
    const list = buckets.get(m.material)||[];
    buckets.set(m.material,list);
    list.push(m);
  });
  for (const [mat,objects] of buckets) {
    if (objects.length<2) continue;
    const geometries=objects.map(m=>{
      const g=m.geometry;
      g.deleteAttribute('uv');
      const indexed=g.index?g:g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
      indexed.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,m.matrixWorld));
      m.removeFromParent();
      return indexed;
    });
    mesh(root,mat,mergeGeometries(geometries));
  }
}

function number(parent,side) {
  const c=document.createElement('canvas');
  c.width=256; c.height=128;
  const g=c.getContext('2d');
  g.fillStyle='#fff5de'; g.font='italic 1000 120px Arial,sans-serif';
  g.textAlign='center'; g.lineWidth=5; g.strokeStyle=g.fillStyle;
  g.fillText('403',128,106); g.strokeText('403',128,106);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  const tag=mesh(parent,new T.MeshBasicMaterial({map,transparent:true}),
    new T.PlaneGeometry(.79,.395),side*.146,.795,-2.34);
  tag.rotation.y=side*pi/2;
}

function gift(parent,mat,x,y,z,s,tilt) {
  const p=group(parent,x,y,z); p.rotation.set(tilt,.22,tilt*.7);
  box(p,mat,0,0,0,s,s,s,.055);
  box(p,mat,0,s*.41,0,s*1.08,s*.22,s*1.08);
  for(const dir of [-1,1]) {
    box(p,gold,0,0,0,s*.19,s*1.06,s*1.09).rotation.y=dir>0?pi/2:0;
    ring(p,gold,dir*s*.14,s*.65,0,s*.136,.032,16).scale.y=.68;
  }
}
function airframe(root) {
  const lights=[], cores=new Map();
  function bulb(parent,color,x,y,z,w,h=w,d=w) {
    if (!cores.has(color)) cores.set(color,new T.MeshBasicMaterial({color:new T.Color(color).lerp(new T.Color(0xffecbd),.38)}));
    const glow=oval(parent,cores.get(color),x,y,z,w,h,d,12);
    lights.push({position:parent.localToWorld(glow.position.clone()),color});
  }
  loft(root,red,[[-3,.02,.02,.34],[-2.78,.17,.18,.32],[-2.4,.24,.26,.28],
    [-1.5,.39,.46,.15],[-.55,.63,.68,.04],[.32,.8,.8],[1,.85,.85],[1.55,.82,.82]]);
  const green=paint(0x00886f,.36);
  const bulbs=[0xff3710,0xffcb43,0x04e894,0xffb51b,0x4abaff,0xffc338];
  for (const side of [-1,1]) {
    // Candy stripe down the fuselage.
    for (const [dy,mat,r] of [[0,ivory,.065],[-.135,gold,.027]]) {
      line(root,mat,r,[[.17,.37,-2.75],[.28,.31,-2.12],[.413,.21,-1.42],
        [.59,.12,-.7],[.75,.055,.06],[.826,.035,.69],[.834,.032,1.35]]
        .map(([x,y,z])=>[x*side,y+dy,z]));
    }
    const wing=group(root,0,-.34,.13);
    wing.rotation.z=side*.09;
    // The elliptical leading edge flows into a rounded wingtip.
    const foil=group(wing,0,0,.24); foil.rotation.y=side*pi/2;
    loft(foil,red,[[.25,.736,.166,0,side*.018],[1.3,.728,.154,0,side*.11],
      [2.36,.714,.132,0,side*.206],[3.51,.691,.114,0,side*.3],
      [3.8,.611,.093,.014,side*.326],[3.97,.36,.062,.04,side*.34],[4.04,.001,.001,.05,side*.345]]);
    for (const [mat,start,end] of [[gold,2.69,2.765],[ivory,2.837,3.101],[gold,3.168,3.244]]) {
      loft(foil,mat,[start,end].map(x=>[x,.77-x*.018,.18-x*.016,0,x*.086*side]));
    }
    bulb(wing,side>0?0x00f498:0xff300c,4*side,.055,-.093,.061,.051,.124);
    // A garland clipped to the leading edge.
    const wire=[];
    for (let i=0;i<=24;i++) {
      const x=.95+i*.113, y=-.109*Math.abs(Math.sin(i*pi/8));
      wire.push([side*x,y,.996-x*.1]);
      if(i%2===0) {
        oval(wing,coal,side*x,y-.036,.996-x*.1,.032,.056,.032,10);
        bulb(wing,bulbs[(i/2)%bulbs.length],side*x,y-.113,1.006-x*.1,.047,.069,.047);
      }
    }
    line(wing,coal,.012,wire,false);
    // The wing emblem is flush with the top of the airfoil.
    const badge=group(wing,side*2.04,.134,.069);
    badge.rotation.set(-pi/2,0,side*.085);
    oval(badge,ivory,0,0,0,.379,.379,.014,36);
    ring(badge,gold,0,0,.006,.369,.016);
    disk(badge,red,0,0,.017,.32,.014);
    const star=new T.Shape();
    for(let k=0;k<10;k++){
      const a=k*pi/5,r=k%2?.125:.281;
      if(k) star.lineTo(Math.sin(a)*r,Math.cos(a)*r);
      else star.moveTo(0,r);
    }
    star.closePath();
    mesh(badge,ivory,new T.ExtrudeGeometry(star,{depth:.004,bevelEnabled:false}),0,0,.026);
    // Braced, fixed landing gear.
    const ax=side*.86;
    for(const z of [-.23,1.1]) line(root,steel,.07,[[side*.39,-.42,z],[ax,-1.14,.5]]);
    line(root,gold,.058,[[0,-.58,.45],[ax,-1.15,.5]]);
    const wheel=group(root,ax,-1.16,.5);
    wheel.rotation.y=side*pi/2;
    ring(wheel,rubber,0,0,0,.27,.129);
    disk(wheel,steel,0,0,0,.23,.17);
    disk(wheel,red,0,0,.096,.196,.041);
    ring(wheel,ivory,0,0,.116,.166,.017);
    oval(wheel,gold,0,0,.135,.092,.092,.05);
    number(root,side);
  }
  oval(root,red,0,.3,-2.48,1.36,.095,.52,40);
  oval(root,red,0,.65,-2.36,.119,.834,.626,40).rotation.x=-.31;
  oval(root,ivory,0,1.19,-2.55,.107,.091,.507,32).rotation.x=-.18;
  oval(root,gold,0,1.375,-2.62,.068,.059,.342,32).rotation.x=-.17;
  bulb(root,0xff1d23,0,1.469,-2.62,.061);
  gift(root,green,.139,.862,-1.037,.64,-.19);
  gift(root,red,-.26,1,-1.46,.55,.14);
  // Padded cockpit rim and instrument hood.
  oval(root,leather,0,.64,-.02,.74,.21,.81);
  const rim=ring(root,gold,0,.754,.015,.685,.047);
  rim.rotation.x=pi/2; rim.scale.y=1.07;
  oval(root,leather,0,.768,.58,.57,.177,.26);
  // Engine cowl with bright trim, bolts and radial cylinders.
  disk(root,wine,0,0,1.33,.864,.105);
  disk(root,gold,0,0,1.405,.88,.076);
  disk(root,red,0,0,1.601,.886,.32);
  ring(root,red,0,0,1.743,.778,.107);
  disk(root,coal,0,0,1.744,.776,.033);
  ring(root,gold,0,0,1.815,.717,.042);
  for(let i=0;i<12;i++) {
    const part=group(root); part.rotation.z=i*pi/6;
    box(part,steel,0,.46,1.79,.158,.34,.095);
    for(let j=0;j<3;j++) box(part,silver,0,.51+.054*j,1.841,.179,.019,.036,.008);
    oval(part,gold,0,.793,1.85,.029,.029,.021,10);
  }
  disk(root,steel,0,0,1.852,.36,.14);
  ring(root,gold,0,0,1.92,.34,.041);
  disk(root,steel,0,0,1.968,.24,.188);
  batch(root);
  return garland(root,lights);
}
function propeller(prop) {
  // Swept highlights on the blade tips, rotating with the shaft.
  const streaks=new T.MeshBasicMaterial({color:0xffe3a2,transparent:true,opacity:.25,depthWrite:false,side:T.DoubleSide});
  for(const offset of [0,pi]) {
    for (const [r,a,l] of [[1.47,.14,.77],[1.422,.15,.39]]) {
      mesh(prop,streaks,new T.RingGeometry(r-.009,r+.009,42,1,offset+pi/2+a,l));
    }
  }
  for (const s of [-1,1]) {
    const blade=group(prop);
    if (s<0) blade.rotation.z=pi;
    blade.rotation.y=.23;
    oval(blade,coal,0,.774,0,.169,.714,.072);
    oval(blade,ivory,0,1.198,0,.144,.059,.066);
    oval(blade,gold,0,1.36,0,.117,.157,.059);
  }
  oval(prop,gold,0,0,.065,.368,.368,.426,40);
  ring(prop,red,0,0,.203,.346,.024);
  batch(prop);
}

function pilot(head) {
  const pink=paint(0xfa876c), lens=finish(paint(0x051135,.139,.48),'lens');
  const glint = new T.MeshBasicMaterial({color:0xc6faff});
  const nose = paint(0xf20a1d,.18,.18);
  nose.emissive.setHex(0x9f0011);
  oval(head,fur,0,.02,0,.808,.832,.71,48);
  for(const s of [-1,1]) {
    // Ears, antlers and their rounded tines.
    const ear=group(head,.868*s,.285,0);
    ear.rotation.z=-s*.937;
    oval(ear,fur,0,0,0,.224,.47,.15);
    oval(ear,pink,0,.049,.076,.15,.339,.081);
    const branch=(r,...pts)=>line(head,antler,r,pts.map(([x,y,z])=>[s*x,y,z]));
    branch(.086,[.42,.5,0],[.68,.843,-.08],[.918,1.172,-.116],[.918,1.529,-.097]);
    branch(.075,[.815,.979,-.11],[1.171,1.105,-.067],[1.286,1.369,.021]);
    branch(.062,[1.16,1.124,-.066],[1.41,1.152,0],[1.528,1.33,.045]);
    branch(.066,[.681,.857,-.07],[.63,1.109,-.157],[.692,1.32,-.129]);
    line(head,leather,.075,[[s*.64,.189,.526],[s*.803,.213,.06],[s*.71,.176,-.31]]);
    // Gold-rimmed ski goggles.
    const g=group(head,s*.346,.129,.616);
    g.rotation.set(-.125,s*.39,s*.094);
    oval(g,leather,0,0,0,.366,.345,.16,32);
    oval(g,gold,0,0,.059,.346,.32,.17,32);
    oval(g,lens,0,0,.117,.294,.269,.147,32);
    line(g,glint,.014,[[-.199,.081,.216],[-.136,.153,.221],[-.043,.194,.218]]);
    oval(g,white,.008,.19,.223,.026,.023,.02,12);
    oval(g,gold,s*.319,0,.083,.052,.075,.043);
    // Cream cheek patches and tiny freckles.
    oval(head,muzzle,s*.172,-.278,.577,.382,.338,.29,32);
    for (const [x,y,z] of [[.373,-.243,.818],[.421,-.305,.788],[.443,-.204,.777]])
      oval(head,fur,s*x,y,z,.021);
  }
  line(head,gold,.051,[[-.081,.173,.812],[0,.206,.844],[.081,.173,.812]]);
  // One crooked grin.
  line(head,dark,.026,[[-.207,-.406,.852],[-.06,-.453,.829],[.09,-.455,.84],[.221,-.403,.863],[.308,-.337,.857]]);
  oval(head,nose,0,-.138,.92,.288,.231,.253,40);
  oval(head,white,-.095,-.039,1.125,.059,.027,.018).rotation.z=.36;
  // A tiny holly sprig pinned to the snowy hat trim.
  const holly=group(head,-.466,.683,.462);
  holly.rotation.z=.36;
  const leaf=paint(0x00875c,.47);
  for(const s of [-1,1]) {
    oval(holly,leaf,s*.116,.094,.062,.079,.182,.041).rotation.z=-s*.86;
    oval(holly,red,s*.068,.006,.114,.074);
  }
  oval(holly,red,0,.095,.138,.071);
  // Stocking cap, rolled trim and bobble.
  const hat=group(head,0,.595,-.065);
  hat.rotation.z=-.132;
  const crown=group(hat);
  crown.rotation.x=-pi/2;
  loft(crown,cherry,[[-.032,.712,.633],[.264,.619,.567,.04],[.548,.435,.406,.084,.06],
    [.746,.269,.246,.078,.158],[.819,.156,.144,.058,.263],[.84,.004,.008,.03,.39]]);
  oval(hat,cherry,.412,.669,.058,.269,.182,.19).rotation.z=-.71;
  const trim=ring(hat,snow,0,.033,0,.675,.163,64);
  trim.rotation.x=pi/2; trim.scale.y=.946;
  for(let i=0;i<28;i++) {
    const a=i*pi/14;
    oval(hat,snow,.686*Math.sin(a),.017,.65*Math.cos(a),.161,.173,.16,14);
  }
  oval(hat,snow,.589,.462,.301,.224);
  for(let i=0;i<12;i++) {
    const a=i*pi/6;
    oval(hat,snow,.589+.136*Math.sin(a),.462+.137*Math.cos(a),.358,.098,.108,.114,12);
  }
  batch(head);
}

export function makePlane() {
  const root=new T.Group();
  const fuselage=group(root);
  const lights=airframe(fuselage);
  const prop=group(root,0,0,2.079);
  propeller(prop);
  const body=group(root,0,.87,.012);
  oval(body,fur,0,.083,0,.527,.56,.48);
  const scarf=ring(body,cherry,0,.372,.035,.484,.151);
  scarf.rotation.x=pi/2;
  for (const s of [-1,1]) {
    oval(body,fur,s*.506,.11,.305,.172,.159,.31).rotation.x=.47;
    oval(body,dark,s*.52,.012,.52,.154,.141,.162);
    ring(body,gold,s*.52,.04,.437,.137,.021,20);
  }
  batch(body);
  const tail=group(root,.284,1.28,-.27);
  const ribbon=loft(tail,cherry,[[-1.836,.061,.165,.64,.33],[-1.64,.055,.189,.65,.255],
    [-1.24,.052,.161,.498,.17],[-.812,.056,.135,.17,.119],[-.372,.053,.143,.126,.113],[0,.052,.119,0,0]]);
  ribbon.material.side=T.DoubleSide;
  for(const z of [-1.74,-1.59]) {
    const band=ring(tail,snow,.255-(z+1.64)*.349,.641,z,.062,.022,24);
    band.scale.y=2.94;band.rotation.x=-.17;
  }
  const head=group(root,0,1.752,0);
  pilot(head);
  return {root,head,prop,tail,lights};
}
