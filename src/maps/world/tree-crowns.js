import { BufferAttribute } from 'three';

// The SF pack's distant leaf volume is a 20-face shell. At the side of a
// valley that shell can fill 30–50 pixels. Keep its UVs, trunk, measured
// height and materials, with two intersecting boughs in the same draw.
// All transforms happen once per species on the World's private GLTFs.
// [centre x,z in radii, width, depth, lower/upper fraction, rotation]
const broad=[
  [-.24,-.15,.82,.82,.04,1,.2],
  [.36,.22,.71,.75,-.035,.85,-.71],
];
const spreading=[
  [-.25,-.11,.82,.88,.08,1,.4],
  [.34,.18,.78,.69,-.055,.78,-.47],
];
const single=[[0,0,1,1,0,1,0]];

function split(geometry,lobes) {
  if(lobes===1)return;
  const n=geometry.attributes.position.count,index=geometry.index;
  for(const [name,attr] of Object.entries(geometry.attributes)) {
    const src=attr.array,array=new src.constructor(lobes*src.length);
    for(let i=0;i<lobes;i++)array.set(src,i*src.length);
    const copy=new BufferAttribute(array,attr.itemSize,attr.normalized);
    geometry.setAttribute(name,copy);
  }
  if(index){
    const faces=new Uint16Array(index.count*lobes);
    for(let i=0;i<lobes;i++)for(let j=0;j<index.count;j++)faces[index.count*i+j]=n*i+index.getX(j);
    geometry.setIndex(new BufferAttribute(faces,1));
  }
}

export function shapeCrown(mesh) {
  const {geometry:g,material:m}=mesh;
  const type=/^tree_(.+)_lod1$/.exec(mesh.name)?.[1];
  if(!type||!m?.name?.startsWith('leaves_')||g.userData.worldCrown)return;
  const attrs=g.attributes;
  if(!attrs.position||!attrs.normal||!attrs.color||Object.values(attrs).some(a=>a.isInterleavedBufferAttribute))return;
  const n=attrs.position.count;
  if(n>120)return;
  const pine=type==='pine'||type==='cypress',needle=pine||type==='conifer';
  const lobes=pine?spreading:type==='conifer'||type==='shrub'?single:broad;
  g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  const w=(max.x-min.x)/2,d=(max.z-min.z)/2,h=max.y-min.y;
  if(Math.min(w,d,h)<.01)return;
  split(g,lobes.length);
  const {position,normal,color}=g.attributes;
  for(let i=0;i<lobes.length;i++) {
    const [dx,dz,sx,sz,low,high,angle]=lobes[i];
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let j=n*i;j<n*(i+1);j++) {
      const x=position.getX(j),z=position.getZ(j),t=(position.getY(j)-min.y)/h;
      // Perturb by local position, not index: UV seams have duplicate
      // vertices and must stay watertight even at extreme camera angles.
      const variation=Math.sin(x*3.8/w+z*2.3/d+t*5.7);
      const width=1+.095*variation;
      const y=low+(high-low)*(t+variation*t*(1-t)*.34);
      position.setXYZ(j,dx*w+width*(sx*c*x-sz*s*z),min.y+h*y,dz*d+width*(sx*s*x+sz*c*z));
      // A crown is a canopy of translucent leaves. Favour skylight on
      // lateral faces and retain the original ambient shading at its core.
      // Blend the authored face normal toward the continuous branch
      // envelope. Adjacent faces share the same light across UV seams.
      const a=(normal.getX(j)*.13+.87*x/w)/sx,b=(normal.getZ(j)*.13+.87*z/d)/sz;
      const ny=(normal.getY(j)*.13+.87*(2*t-1))/(high-low)+.51;
      const inv=1/Math.max(.001,Math.hypot(a,b,ny));
      normal.setXYZ(j,(a*c-b*s)*inv,ny*inv,(a*s+b*c)*inv);
      const light=(.96+.055*variation)*(i ? .94 : 1);
      color.setXYZ(j,(.2+.8*color.getX(j))*light,(.2+.8*color.getY(j))*light,(.18+.82*color.getZ(j))*light);
    }
  }
  // The darker needle texture needs slightly more diffuse reflection.
  // No emissive term: trees must still disappear into a moonless night.
  m.color.multiplyScalar(needle?1.96:1.37);
  g.computeBoundingBox();g.computeBoundingSphere();
  g.userData.worldCrown=true;
  if(lobes.length>1) {
    // At shadow-map resolution the two branches cover one silhouette.
    // Draw just the upper one per cascade. Restore the full colour pass.
    const count=(g.index?.count||position.count)/lobes.length;
    mesh.onBeforeShadow=()=>{g.drawRange.count=count;};
    mesh.onAfterShadow=()=>{g.drawRange.count=Infinity;};
  }
}

// Some distant trunks in the source pack stop several metres below the
// foliage. On the World stream's private meshes, extend only a detached
// trunk to the lower third of its own crown. Preserve its root and width.
export function seatCrown(group) {
  for(const mesh of group.children) {
    if(!mesh.name?.endsWith('_lod1')||!mesh.material?.name?.startsWith('bark_'))continue;
    const crown=group.children.find(o=>o.name===mesh.name&&o.geometry?.userData.worldCrown);
    if(!crown)continue;
    const {min,max}=crown.geometry.boundingBox,g=mesh.geometry;
    g.computeBoundingBox();
    const base=g.boundingBox.min.y,top=g.boundingBox.max.y;
    if(top>=min.y||top-base<.01)continue;
    const target=min.y+.30*(max.y-min.y);
    g.translate(0,-base,0).scale(1,(target-base)/(top-base),1).translate(0,base,0);
    g.computeBoundingSphere();
  }
}

export function canopyShadows(group,quality) {
  for(const mesh of group.children)if(mesh.geometry?.userData.worldCrown)
    mesh.castShadow=!!quality?.cityShadows;
}

// The SF near pack contains the matching foliage detail maps and shares
// its albedo with the distant model. Reuse its normals when it arrives.
// This is per stream, after the near pass has been precompiled. No new
// texture, request, program permutation or change to the SF map.
export function leafDetail(group) {
  const normals=new Map();
  for(const mesh of group.children) {
    const m=mesh.material;
    if(!mesh.name?.endsWith('_lod0')||!m?.name)continue;
    if(m.name.startsWith('cards_')&&m.alphaTest>0&&!m.userData.worldLeafLight) {
      // Transparent texels in the pack carry black RGB. Reject the dark
      // low-coverage edge of their mipmaps while keeping the silhouette.
      m.alphaTest=Math.max(.57,m.alphaTest);
      m.color.multiplyScalar(/^cards_(pine|cypress|conifer)$/.test(m.name)?1.31:1.12);
      m.userData.worldLeafLight=true;
    }
    if(!m.name.startsWith('leaves_')||!m.normalMap)continue;
    if(!m.userData.worldLeafLight) {
      m.color.multiplyScalar(1.19);
      m.userData.worldLeafLight=true;
    }
    normals.set(m.name,m);
  }
  for(const mesh of group.children) {
    const m=mesh.material;
    if(!mesh.geometry?.userData.worldCrown||m.normalMap||!mesh.geometry.attributes.uv)continue;
    const near=normals.get(m.name.replace(/_far$/,''));
    if(!near)continue;
    m.normalMap=near.normalMap;
    m.normalScale.copy(near.normalScale).multiplyScalar(.73);
    m.needsUpdate=true;
  }
}

// Distant instances thin into a photograph of the canopy itself. Ease
// their sunlit yellow-green toward the deeper aerial tone at the same
// time. Work directly from each unchanged source tint, never the last
// frame. Per-root range avoids a 250 m grid of visible colour steps.
export function tintFar(dst,offset,src,points,n,x,y,z,range) {
  const inv=1/(range*range);
  for(let i=0,j=0,k=0;i<n;i++,j+=3,k+=4) {
    const dx=points[k]-x,dy=points[k+1]-y,dz=points[k+2]-z;
    const d2=(dx*dx+dy*dy+dz*dz)*inv;
    const a=Math.max(0,Math.min(1,(d2-.25*.25)/(.80*.80-.25*.25)));
    const p=a*a*(3-2*a);
    dst[offset+j]=src[j]*(1-.38*p);
    dst[offset+j+1]=src[j+1]*(1-.46*p);
    dst[offset+j+2]=src[j+2]*(1-.13*p);
  }
}
