// Passenger decks. The two frames below follow the original model layouts in
// blender/aircraft/{a320neo/cockpit_layout,b737/fdlayout}.py. All dimensions in mm.
// A single indexed mesh under "interior" shares one static atlas. No light, render
// target, animation, live display copy or new shadow caster. Never cover a screen.
import * as THREE from 'three';

const atlasWidth = 1024, atlasHeight = 512;
const dark = 0x0f151d, edge = 0x47586e;
const white = 0xffffff;
const installed = new WeakMap();

// A little packing shelf for the printed parts. Repeated parts reuse exactly the same texels.
function makeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = atlasWidth; canvas.height = atlasHeight;
  const g = canvas.getContext('2d', { alpha: false });
  g.fillStyle = 'white'; g.fillRect(0,0,32,32);
  let x = 40, y = 0, row = 32;
  const items = new Map();
  function put(key, w, h, draw) {
    if (items.has(key)) return items.get(key);
    if (x + w + 6 > canvas.width) { y += row + 6; x = 0; row = 0; }
    if (y + h > canvas.height) throw new Error('deck atlas overflow');
    g.save(); g.translate(x,y); g.beginPath(); g.rect(0,0,w,h); g.clip();
    draw(g,w,h); g.restore();
    const uv = [x+1,y+1,x+w-1,y+h-1];
    items.set(key,uv); x += w + 6; row = Math.max(row,h);
    return uv;
  }
  function badge(text, bg='#1b2735', ink='#c7d6e3') {
    const lines = text.split('/');
    const w = Math.max(76,20+Math.max(...lines.map(t=>t.length))*13);
    return put(text+bg+ink,w,lines.length*25+6,(g,w,h)=>{
      g.fillStyle=bg; g.fillRect(0,0,w,h);
      g.strokeStyle='#ffffff38'; g.lineWidth=2; g.strokeRect(2,2,w-4,h-4);
      g.font='600 21px Arial, sans-serif'; g.fillStyle=ink; g.textAlign='center'; g.textBaseline='middle';
      lines.forEach((t,i)=>g.fillText(t,w/2,16+i*25,w-12));
    });
  }
  const bolt = put('screw',48,48,g=>{
    g.fillStyle='#111923'; g.fillRect(0,0,48,48);
    const f=g.createLinearGradient(0,0,20,46);
    f.addColorStop(0,'#eff5ff'); f.addColorStop(.32,'#8494a4'); f.addColorStop(.78,'#303e50'); f.addColorStop(1,'#92a1ae');
    g.fillStyle=f; g.beginPath(); g.arc(24,24,21,0,2*Math.PI); g.fill();
    g.translate(24,24); g.rotate(.57); g.fillStyle='#101721'; g.fillRect(-13,-3,26,6); g.fillRect(-3,-13,6,26);
  });
  const speaker = put('perforations',144,144,g=>{
    g.fillStyle='#1b2430'; g.fillRect(0,0,144,144);
    for (let j=0;j<21;j++) for(let i=0;i<20;i++) {
      const x=i*7+3+(j%2)*3,y=j*7+3;
      g.fillStyle='#576273';g.fillRect(x,y+1,4,4);g.fillStyle='#030914';g.fillRect(x,y,4,4);
    }
  });
  const digits = Array.from('0123456789-',ch=>put('glyph'+ch,26,42,g=>{
    g.fillStyle='#090c10'; g.fillRect(0,0,26,42);
    g.fillStyle='#ffce82'; g.textAlign='center'; g.textBaseline='middle';
    g.font='bold 34px Menlo, monospace'; g.fillText(ch,13,22);
  }));
  const tex=new THREE.CanvasTexture(canvas);
  tex.name='deck-engraving'; tex.colorSpace=THREE.SRGBColorSpace; tex.flipY=false;
  tex.anisotropy=4;
  return { tex, bolt, speaker, badge, digits };
}

export function deckGeometry(boeing, atlas) {
  const xyz=[], rgb=[], uv=[], indices=[];
  const windows=[];
  const colour = new THREE.Color();
  const plain = [12,12,20,20];
  // top edge in model space, slope of the downwards axis
  let originY, originZ, c, s;
  function frame(top, z, slope) {
    originY=top; originZ=z; c=1/Math.hypot(1,slope); s=c*slope;
  }
  function vertex(x,y,z,tint,u,v) {
    xyz.push(x*.001,(originY-y*c+z*s)*.001,(originZ+y*s+z*c)*.001);
    colour.setHex(tint); rgb.push(colour.r,colour.g,colour.b);
    uv.push(u/atlasWidth,v/atlasHeight);
  }
  function quad(a,b,d,e,tint,map=plain,low=tint) {
    const n=xyz.length/3;
    vertex(...a,tint,map[0],map[1]); vertex(...b,tint,map[2],map[1]);
    vertex(...d,low,map[2],map[3]); vertex(...e,low,map[0],map[3]);
    indices.push(n,n+2,n+1,n,n+3,n+2);
  }
  function plate(x,y,w,h,z,tint,map,low) {
    const l=x-w/2,r=x+w/2,t=y-h/2,b=y+h/2;
    quad([l,t,z],[r,t,z],[r,b,z],[l,b,z],tint,map,low);
  }
  function screw(x,y,z,diam=6) { plate(x,y,diam,diam,z,white,atlas.bolt); }
  function readout(x,y,w,count,key) {
    plate(x,y,w,17.6,3.1,0x090c10);
    windows.push({first:uv.length/2,count,key});
    const pitch=Math.min(10,(w-3)/count);
    for(let i=0;i<count;i++) plate(x+pitch*(i-(count-1)/2),y,pitch,16.8,3.6,white,atlas.digits[10]);
  }
  function print(x,y,w,h,z,text,bg,ink) { plate(x,y,w,h,z,white,atlas.badge(text,bg,ink)); }
  function rim(x,y,w,h,z,thick=2) {
    plate(x,y-h/2,w,thick,z,0x65768a,plain,0x283649);
    plate(x,y+h/2,w,thick,z,0x141b25,plain,0x060b13);
    plate(x-w/2,y,thick,h,z,edge); plate(x+w/2,y,thick,h,z,dark);
  }
  function disk(x,y,r,z,tint,map=plain,n=20) {
    const start=xyz.length/3;
    function at(a,b) {
      vertex(x+a*r,y+b*r,z,tint,map[0]+(a+1)*(map[2]-map[0])*.5,map[1]+(b+1)*(map[3]-map[1])*.5);
    }
    at(0,0);
    for(let i=0;i<n;i++){
      const angle=2*Math.PI*i/n; at(Math.cos(angle),Math.sin(angle));
      indices.push(start,start+(i+1)%n+1,start+i+1);
    }
  }
  function dial(x,y,r,z) {
    // Turned collar, alternating knurled facets, inset face and a painted index.
    disk(x,y,r+3.2,1.7,dark);
    for(let i=0;i<28;i++){
      const a=i*Math.PI/14, b=(i+1)*Math.PI/14;
      const at=(angle,rad,d)=>[x+Math.cos(angle)*rad,y+Math.sin(angle)*rad,d];
      const facet=i%2?0x343c47:0x7e8a99;
      quad(at(a,r+1.3,3),at(b,r+1.3,3),at(b,r,z),at(a,r,z),facet,plain,i%2?0x17212e:0x617180);
      quad(at(a,r,z),at(b,r,z),at(b,r-1.8,z+1.4),at(a,r-1.8,z+1.4),Math.sin(a)<0?0xc7cdd1:0x586577);
    }
    disk(x,y,r-1.7,z+1.42,boeing?0x26303c:0x718194);
    disk(x,y,r*.57,z+1.52,boeing?0x18232e:0x536173);
    plate(x,y-r*.57,1.65,r*.6,z+1.7,0xf0f3de);
  }
  function du(x,y,size,depth,tag) {
    const half=size/2, rail=boeing?13.3:14.1;
    for(const side of [-1,1]){
      const sx=x+side*(half+rail/2+.4), sy=y+side*(half+rail/2+.4);
      plate(sx,y,rail,size+2*rail,depth,0x222d3b,plain,0x0b111a);
      plate(x,sy,size+1,rail,depth,0x1c2735,plain,0x0b111a);
      for(const end of [-1,1]) screw(sx,y+end*(half+6),depth+.5,5.2);
    }
    rim(x,y,size+rail*2,size+rail*2,depth+.3,1.6);
    rim(x,y,size+2.4,size+2.4,depth+.35,1.5);
    print(x,y+half+7.7,tag.length>4?35:23,6,depth+.6,tag,'#131d28','#a4b8c9');
    for(const k of [-1,1]) plate(x+k*(half-17),y+half+7,16,1.7,depth+.6,0x536074);
  }
  // Active display glass is left behind the lip, with its original coordinates and live texture.
  if (boeing) {
    frame(516.43,-15491.5,60/474);
    for(const sign of [-1,1]) {
      du(558*sign,199,200,15.2,'PFD'); du(328*sign,199,200,15.2,'ND');
      rim(742*sign,192,118,209,2);
      for(const y of [96,288]) for(const x of [691,793]) screw(sign*x,y,2.5);
      for(const x of [405,475]) dial(sign*x,63,10.5,16);
      dial(sign*742,274,9.5,14);
    }
    du(0,199,200,15.2,'ENGINE');
  } else {
    frame(360,-14762,64/475);
    for(const sign of [-1,1]) {
      du(sign*588,110,158,12.8,'PFD'); du(sign*392,110,158,12.8,'ND');
      const x=sign*772;
      disk(x,192,36,2.2,edge); disk(x,192,34.5,2.6,dark); disk(x,192,31,3,white,atlas.speaker,36);
      rim(x,77,151,119,2.2);
      for(const dx of [-69,69]) for(const y of [24,130]) screw(x+dx,y,2.8);
      for(const dx of [-47,47]) dial(x+dx,70,7.6,14);
      for(const dx of [-47,0,47]) dial(x+dx,112,7.6,14);
    }
    du(0,110,158,12.8,'E/WD'); du(0,306,158,12.8,'SD');
  }
  // The shield is a distinct sloping face, higher and closer to the eye on the 737.
  if (boeing) {
    frame(656,-15400,30/106);
    for (const sign of [-1,1]) {
      const x=sign*642;
      print(x-sign*18,59,31,29,11.6,'FIRE/WARN','#371e25','#b1928c');
      print(x+sign*18,59,31,29,11.6,'MASTER/CAUTION','#372e22','#bba882');
      rim(x,59,80,78,3); rim(sign*533,60,116,56,3);
      for(const xx of [318,449,477,588,678]) for(const y of [11,99]) screw(sign*xx,y,4);
      for(const xx of [345,435]) dial(sign*xx,35,10.7,16);
      for(const d of [-22,24]) dial(sign*390+d,66,11,16);
    }
    for(const [x,r] of [[-280,11],[-150,11.5],[-40,12.5],[66,12.5],[280,11]]) dial(x,66,r,19);
    plate(0,109,1360,3,3,0x455363,plain,0x0e1118);
    rim(0,55,617,101,2);
    readout(-150,34,50,3,'speed');
    readout(-40,34,40,3,'heading');
    readout(66,34,58,5,'altitude');
    readout(152,34,48,5,'blank');
  } else {
    frame(456,-14755,14/89);
    for(const sign of [-1,1]) {
      const x=sign*510;
      print(x,26,24,24,9,'MASTER/WARN','#3d242d','#bc9b94');
      print(x,58,24,24,9,'MASTER/CAUT','#393123','#c2af85');
      rim(x,42,34,69,2);
      for(const xx of [157,175,350,372,485,535,851]) for(const y of [7,82]) screw(sign*xx,y,2.5);
      // Vent slot above the captain and first officer outer instrument panels.
      plate(sign*714,47,191,47,2.3,0x253849,plain,0x101a27);
      rim(sign*714,47,192,48,2.6);
      for(let i=-3;i<=3;i++) plate(sign*714,47+i*5.4,174,3.5,3.0,0x4f6171,plain,0x080e14);
      for(const xx of [638,690,742,794]) plate(sign*xx,47,2.4,38,3.3,0x202e3c);
      rim(sign*262.5,45,191,85,1.6);
      dial(sign*326,48,8.6,19);
    }
    rim(0,45,325,85,1.6);
    plate(0,89,1700,3,3,0x303949,plain,0x080d15);
    for(const x of [-107,-37,61,125]) dial(x,58,11.8,21);
    readout(-113,22,52,3,'speed');
    readout(-37,22,48,3,'heading');
    readout(69,22,60,5,'altitude');
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices);
  geo.userData.windows=windows;
  return geo;
}

// Read the simulation's selected targets, never baked example numbers. Degree and unit
// conversions match avionics/core.js. Only changed digits update a tiny UV range.
export function followTargets(geometry,digits) {
  const attr=geometry.attributes.uv;
  attr.setUsage(THREE.DynamicDrawUsage);
  const windows=geometry.userData.windows;
  return function update(ap,declination) {
    for(const w of windows) {
      const v=ap?.[w.key];
      let next=-1;
      if (Number.isFinite(v)) {
        if (w.key==='heading' && (ap.on || v!==0)) next=(Math.round(v-declination)%360+360)%360;
        if (w.key==='altitude' && v>0) next=Math.round(v/0.3048);
        if (w.key==='speed' && v>0) next=Math.round(v*3600/1852);
      }
      if (next===w.last) continue;
      const was=w.last; w.last=next;
      if (was===undefined && next<0) continue;
      for(let i=w.count-1;i>=0;i--) {
        const [l,t,r,b]=digits[next<0?10:next%10], j=w.first+i*4;
        attr.setXY(j,l/atlasWidth,t/atlasHeight); attr.setXY(j+1,r/atlasWidth,t/atlasHeight);
        attr.setXY(j+2,r/atlasWidth,b/atlasHeight); attr.setXY(j+3,l/atlasWidth,b/atlasHeight);
        if (next>=0) next=Math.floor(next/10);
      }
      attr.addUpdateRange(w.first*2,w.count*8);
      attr.needsUpdate=true;
    }
  };
}

export function attachDeckTrim(root,id) {
  const group=root.getObjectByName('interior');
  if (!group || !['a320neo','b737'].includes(id)) return;
  if (installed.has(group)) {
    group.getObjectByName('deck_trim').castShadow = false;
    return installed.get(group);
  }
  const atlas=makeAtlas();
  const mat=new THREE.MeshBasicMaterial({map:atlas.tex, vertexColors:true, toneMapped:false, fog:false});
  const mesh=new THREE.Mesh(deckGeometry(id==='b737',atlas),mat);
  mesh.name='deck_trim'; mesh.castShadow=false; mesh.receiveShadow=false;
  const update=followTargets(mesh.geometry,atlas.digits);
  const trim={ mesh, update };
  group.add(mesh); installed.set(group,trim);
  return trim;
}
