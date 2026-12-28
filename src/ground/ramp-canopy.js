import * as T from 'three';
import { ease, rad } from './ramp-traffic.js';

// Sections measured on the local exterior meshes, relative to the 1L sill.
// Each triple is [forward, height, inboard]. The return curves down before
// the flight deck glazing on the short noses. No raycasts at runtime.
const profiles={
  a350:[
    [-1.24,0,-.078],[-1.24,.24,-.103],[-1.24,.48,-.11],[-1.24,.72,-.099],
    [-1.24,.96,-.07],[-1.24,1.188,-.026],[-1.24,1.404,.034],[-1.24,1.61,.107],
    [-1.24,1.77,.174],[-1.24,1.95,.264],[-1.24,2.21,.42],[-1.223,2.261,.456],
    [-1.159,2.31,.495],[-.803,2.31,.523],[-.447,2.31,.55],[-.091,2.31,.592],
    [.265,2.31,.642],[.6,2.31,.7],[.724,2.29,.704],[.795,2.22,.67],
    [.815,2.096,.586],[.816,1.94,.487],[.834,1.784,.405],[.95,1.638,.354],
    [1.062,1.526,.328],[1.157,1.437,.311],[1.301,1.365,.313],[1.418,1.314,.319],
    [1.575,1.192,.312],[1.734,1.112,.323],[1.87,1.032,.331],[1.978,.941,.333],[2.065,.829,.329],
    [2.12,.62,.306],[2.12,.402,.285],[2.12,.2,.281],[2.12,0,.29],
  ],
  a320neo:[
    [-.965,0,-.013],[-.965,.24,-.044],[-.965,.48,-.048],[-.965,.72,-.026],
    [-.965,.96,.024],[-.965,1.188,.099],[-.965,1.404,.199],[-.965,1.61,.323],
    [-.965,1.77,.445],[-.965,1.918,.583],[-.948,1.969,.638],[-.884,2.018,.695],
    [-.57,2.018,.71],[-.262,2.018,.736],[.049,2.018,.779],[.36,2.018,.839],
    [.65,2.012,.905],[.94,1.99,.966],[1.21,1.927,.976],[1.432,1.83,.928],
    [1.607,1.7,.837],[1.711,1.55,.719],[1.734,1.408,.602],[1.734,1.271,.503],
    [1.734,1.062,.384],[1.734,.85,.297],[1.734,.62,.233],[1.734,.402,.199],
    [1.734,.2,.19],[1.734,0,.197],
  ],
  b737:[
    [-.965,0,-.089],[-.965,.24,-.135],[-.965,.48,-.157],[-.965,.72,-.154],
    [-.965,.96,-.118],[-.965,1.188,-.047],[-.965,1.404,.055],[-.965,1.61,.191],
    [-.965,1.77,.33],[-.965,1.895,.466],[-.948,1.946,.533],[-.884,1.995,.609],
    [-.578,1.995,.655],[-.272,1.995,.707],[.034,1.995,.771],[.34,1.995,.856],
    [.59,1.99,.936],[.865,1.966,1.008],[1.14,1.88,.962],[1.353,1.793,.907],
    [1.551,1.686,.839],[1.69,1.546,.732],[1.73,1.4,.606],[1.73,1.271,.504],
    [1.73,1.062,.378],[1.73,.85,.294],[1.73,.62,.244],[1.73,.402,.235],
    [1.73,.2,.248],[1.73,0,.276],
  ],
};

const back=.695;
function canopy(id){
  const wide=id==='a350',line=profiles[id]||profiles.a320neo;
  const left=wide?11:10,right=wide?19:18;
  const positions=[],colors=[],indices=[],weights=[];
  const tint=new T.Color(),mix=T.MathUtils.lerp;
  // The cab end is rectangular. Six fabric pleats fan out towards the
  // contoured compression pad. Share vertices along each curved rib.
  function loop(t,offset){
    return line.map(([d,y,x],i)=>{
      const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      const start=i<=left ? -1.28 : i>=right ? 2.16 :
        mix(-1.28,2.16,(d-line[left][0])/(line[right][0]-line[left][0]));
      const high=i<left ? y/line[left][1] : i>right ? y/line[right][1] : 1;
      // Keep the throat at full width through the plug's forward sweep.
      // The last two pleats then turn away from the cockpit windows.
      const taper=wide ? Math.max(0,(t-.66)/.34) : t;
      return [(back+x-.009)*t,mix(2.5*high,y,taper)+dx/len*offset,
        -mix(start,d,taper)+dy/len*offset,t];
    });
  }
  function strip(a,b,color){
    const base=positions.length/3;
    tint.setHex(color);
    for(let i=0;i<a.length;i++){
      for(const [x,y,z,t] of [a[i],b[i]]){
        positions.push(x,y,z);
        colors.push(tint.r,tint.g,tint.b);
        weights.push(ease((t-.06)/.78));
      }
      const n=base+2*i;
      if(i)indices.push(n-2,n-1,n,n,n-1,n+1);
    }
  }
  let previous=loop(0,.061);
  function fold(t,size,color){
    const next=loop(t,size);strip(previous,next,color);previous=next;
  }
  for(let i=0;i<6;i++){
    fold(.147*i+.066,.105,0x52606a);
    fold(.147*i+.147,.025,0x292f38);
  }
  fold(.909,.087,0x323944);
  fold(.942,.086,0x242a34);
  fold(.989,.041,0x1b2128);
  fold(1,0,0x111823);
  fold(.942,-.039,0x252e38);
  fold(.66,-.045,0x35414a);
  fold(0,-.048,0x35414a);

  // Flexible toe plate just below the lifting plug, matching the taper
  // ahead and behind the door. The middle tread is fixed to the floor.
  const floor=wide ? [[-1.24,-.078],[-.6,-.04],[0,0],[.8,.088],[1.47,.185],[2.12,.29]]
    : id==='b737' ? [[-.965,-.089],[-.6,-.056],[0,0],[.8,.114],[1.47,.229],[1.73,.276]]
    : [[-.965,-.013],[-.6,-.01],[0,0],[.8,.061],[1.47,.15],[1.734,.197]];
  const edge=(dy,t)=>floor.map(([d,x])=>[(back+x-.018)*t,dy,-d,t]);
  strip(edge(-.035,0),edge(-.035,.84),0x596570);
  strip(edge(-.035,.84),edge(-.035,1),0x212730);
  strip(edge(-.035,1),edge(-.176,1),0x171e27);
  strip(edge(-.176,1),edge(-.176,0),0x363c46);

  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return {geometry:g,align:fitSeal(g,new Float32Array(weights))};
}

// The tunnel end stays square. The outer lip and toe plate meet the
// tilted fuselage in the 1L sill frame. Distribute that difference
// through the pleats, always starting from the original fabric.
function fitSeal(geometry,weights){
  const {position}=geometry.attributes;
  const up=new T.Vector3(0,1,0),v=new T.Vector3(),turned=new T.Vector3();
  const last=new T.Quaternion(),relative=new T.Quaternion();
  let rest;
  return (h,rotation)=>{
    if(rotation)relative.setFromAxisAngle(up,h*rad).multiply(rotation).normalize();
    else relative.identity();
    if(1-Math.abs(last.dot(relative))<5e-10)return;
    last.copy(relative);
    rest??=position.array.slice();
    if(1-Math.abs(relative.w)<5e-10)position.array.set(rest);
    else for(let i=0;i<position.count;i++){
      if(!weights[i])continue;
      v.fromArray(rest,3*i);
      turned.copy(v);turned.x-=back;
      turned.applyQuaternion(relative);turned.x+=back;
      v.lerp(turned,weights[i]);
      position.setXYZ(i,v.x,v.y,v.z);
    }
    position.needsUpdate=true;
    geometry.computeVertexNormals();
    geometry.boundingSphere=geometry.boundingBox=null;
  };
}

export function bridgeCanopy(root,id,lamps){
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.87});
  const {geometry,align}=canopy(id);
  const shell=new T.Mesh(geometry,fabric),lod=new T.LOD();
  shell.name='bridge-canopy';
  shell.castShadow=shell.receiveShadow=true;
  lamps.apply(shell);
  lod.addLevel(shell,0);
  lod.addLevel(new T.Group(),158,.1);
  lod.visible=false;
  root.add(lod);
  return {
    begin(){lod.visible=false;},
    draw(head,k,rotation){
      lod.visible=true;
      lod.position.copy(head);
      lod.rotation.y=-head.h*rad;
      align(head.h,rotation);
      shell.position.x=2.53-back;
      // Extend only over the final approach. Varying this local scale
      // avoids a mesh upload while the tunnel moves.
      shell.scale.x=.23+.77*ease((k-.78)/.22);
    },
    dispose(){lod.removeFromParent();shell.geometry.dispose();fabric.dispose();},
  };
}
