import * as T from 'three';
import { rad, station } from './ramp-traffic.js';

// A streamed regional apron is laid at its far elevation. Both pavement
// shaders lower fitted surfaces in the close view. Read the amount from
// the apron at this stand, never from a neighbouring or unloaded field.
// Local maps already supply the near elevation to ramp equipment.
export function apronSink(bay,pavement){
  const terrain=bay.parent?.parent?.children.find(o=>o.name==='world-terrain');
  if(!terrain || pavement<=0)return ()=>0;
  const p=new T.Vector3();
  let region,airports,field,apron;
  return ()=>{
    if(!terrain.visible || !terrain.parent)return 0;
    if(!region?.visible || region.parent!==terrain){
      region=terrain.children.find(o=>o.visible && o.name.startsWith('native-region-'));
      airports=field=apron=null;
    }
    if(!region)return 0;
    if(airports?.parent!==region)airports=region.children.find(o=>o.name==='airports');
    if(!airports?.visible)return 0;
    if(field?.parent!==airports || apron?.parent?.parent!==field){
      field=apron=null;
      for(const candidate of airports.children){
        const base=candidate.children.find(o=>o.name.startsWith('apt-ground-'));
        const surface=base?.children.find(o=>o.name==='apt-apron');
        const sphere=surface?.geometry?.boundingSphere;
        if(!sphere || surface.userData.off!==pavement)continue;
        surface.worldToLocal(bay.getWorldPosition(p));
        if(Math.hypot(p.x-sphere.center.x,p.z-sphere.center.z)>sphere.radius)continue;
        field=candidate;apron=surface;break;
      }
    }
    return field?.visible && apron.parent.visible && apron.visible
      ? apron.material.userData.uniforms?.uSink?.value??0 : 0;
  };
}

// One small, linear coverage mask for all the contact patches at a stand.
// A quad per patch leaves room for the aircraft bogies and a curved hose
// with fewer triangles than the old 20-sided discs. No shadow-map pass.
function falloff() {
  const size=32, pixels=new Uint8Array(size*size*4).fill(255);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.hypot(x-15.5,y-15.5)/15.5;
    pixels[4*(y*size+x)+3]=Math.round(255*(1-T.MathUtils.smoothstep(r,.14,1)));
  }
  const map=new T.DataTexture(pixels,size,size);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function contactShadows(root) {
  const capacity=64, map=falloff();
  const plane=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const tint=new T.InstancedBufferAttribute(new Uint8Array(4*capacity).fill(255),4,true);
  plane.setAttribute('color',tint.setUsage(T.DynamicDrawUsage));
  const shade=new T.InstancedMesh(plane,new T.MeshBasicMaterial({
    color:0x080e17,map,transparent:true,depthWrite:false,vertexColors:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  }),capacity);
  shade.name='apron-contact';
  shade.count=0;
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(shade);
  const contact=new T.Object3D();
  let changed=false;
  function shadow(p,h,x,z,opacity=.68,grade) {
    const i=shade.count++;
    contact.position.set(p.x,p.y+.026,p.z);
    contact.scale.set(x,1,z);
    contact.rotation.y=-h*rad;
    contact.updateMatrix();
    if(grade){
      // Preserve the footprint in plan view. Local +X is starboard,
      // +Z runs aft. Lift all four corners onto the same tangent plane.
      contact.matrix.elements[1]=x*grade.right;
      contact.matrix.elements[9]=z*grade.aft;
    }
    shade.setMatrixAt(i,contact.matrix);
    const alpha=Math.round(opacity*255);
    if(tint.array[4*i+3]!==alpha){
      tint.array[4*i+3]=alpha;
      changed=true;
    }
  }
  return {
    shadow,
    begin(){shade.count=0;},
    finish(){
      shade.visible=shade.count>0;
      shade.boundingSphere=null;
      if(changed)tint.needsUpdate=true;
      changed=false;
      const a=shade.instanceMatrix;
      a.clearUpdateRanges();
      if(shade.count){
        a.addUpdateRange(0,16*shade.count);
        a.needsUpdate=true;
      }
    },
    dispose(){
      shade.removeFromParent();
      shade.dispose();shade.material.dispose();plane.dispose();map.dispose();
    },
  };
}

// The flight model reports one contact per axle. Tyre centres within that
// pair are measured on wheel_main_* in the three exterior GLBs.
const spacing={a350:.87,a320neo:.465,b737:.435};

// Broad, low-contrast ambient occlusion under the keel, fairing and low
// nacelles. It supplements the directional shadow, including in shade.
// Longitudinal offsets from structure.nacelle to the low part of each
// intake were measured on the exterior meshes.
function underbody({id,length,fuselageRadius:r,structure},front){
  if(!length || !r || !structure?.belly || !structure.nacelle)return [];
  const {belly,nacelle}=structure,step=length*.19,depth=.36/(1+belly.height);
  const engine=nacelle.z-front.z+({a350:.21,a320neo:.7,b737:2.02})[id];
  const radius=id==='a350'?2.54:id==='a320neo'?1.91:1.67;
  return [
    [0,0,r*1.53,step,depth*.7],
    [step,0,r*1.8,step*1.18,depth],
    [2*step,0,r*2.16,step*1.22,depth*1.32],
    [3*step,0,r*1.77,step*1.14,depth*.82],
    ...[-1,1].map(s=>[engine,nacelle.x*s,radius,radius*1.62,.44/(1+nacelle.clearance)]),
  ];
}

export function mainGearShadows(spec,ground,pavement,shadow){
  const contacts=spec?.contacts || [];
  const front=contacts.find(c=>c.kind==='nose')?.position;
  const half=spacing[spec?.id];
  if(!front || !half)return;
  const main=contacts.filter(c=>c.kind==='main').map(({position:p})=>({
    d:front.z-p.z, side:p.x-front.x,
  }));
  if(!main.length)return;
  const wide=spec.id==='a350',body=underbody(spec,front);
  const grade={aft:0,right:0};
  const wheelbase=main.reduce((n,a)=>n-a.d,0);
  const track=main.reduce((n,a)=>n+Math.abs(a.side),0);
  // Cache terrain under each axle, separate from the steered nose wheel.
  // The fuel truck and the moving cases do not move the aircraft.
  let previous;
  return nose=>{
    const moved=!previous || Math.hypot(nose.x-previous.x,nose.z-previous.z)>.01 ||
      Math.abs(nose.h-previous.h)>.01 || nose.y!==previous.y;
    const base=nose.y+pavement;
    if(moved){
      // Symmetric axles give us the along-track slope and crossfall
      // without any extra terrain reads while towing.
      let aft=0,right=0;
      for(const axle of main){
        axle.y=ground(station(nose,axle.d,axle.side),pavement).y;
        aft+=axle.y-base;
        right+=Math.sign(axle.side)*(axle.y-base);
      }
      grade.aft=aft/wheelbase;
      grade.right=right/track;
      previous={...nose};
    }
    for(const [aft,side,x,z,opacity] of body){
      const p=station(nose,-aft,side);
      p.y=base+grade.aft*aft+grade.right*side;
      shadow(p,p.h,x,z,opacity,grade);
    }
    for(const axle of main){
      const p=station(nose,axle.d,axle.side);
      p.y=axle.y;
      shadow(p,p.h,wide?1.92:1.27,wide?1.45:1.22,.29,grade);
      for(const s of [-1,1]){
        const centre=station(p,0,s*half);
        centre.y=p.y+grade.right*s*half;
        shadow(centre,p.h,wide?.58:.44,wide?.79:.64,.88,grade);
      }
    }
  };
}
