// The cover worker writes a signed distance in the existing red channel.
// The array texture is sRGB (shared with night lights), so the GPU decodes
// to linear distances *before* filtering, just like the local ground map.
// From 6 m outside (+) to 8 m inside (-) the maximum error is 7 cm.
const widths=new Map(Object.entries({
  motorway:13, trunk:11, primary:10, secondary:8.5, tertiary:7, minor:5.6,
  service:3.8, track:3, busway:6, rail:4, transit:3.4, pier:5, bridge:8,
}));
const encoded=new Uint8Array(1025);
for(let i=0;i<=1024;i++) {
  const v=i/1024;
  encoded[i]=Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
}

// Full carriageway, in metres. Bridge slabs include additional side rails.
export function streetWidth(p) {
  if(p.brunnel==='tunnel'||+p.indoor===1||p.indoor==='yes'||+p.layer<0||
    p.subclass==='platform'||p.subclass==='corridor')return 0;
  if(p.class==='path')return p.subclass==='footway'||p.subclass==='pedestrian'?2.4:0;
  const width=widths.get(p.class);
  if(!width)return 0;
  return +p.ramp===1?5:p.subclass==='pedestrian'?4.2:width;
}

function streetClass(p,width) {
  // Paths and rails on a viaduct must retain the water beneath them.
  if(p.brunnel==='bridge'||p.class==='bridge')return 6;
  if(p.class==='pier'||p.class==='path'||p.class==='track'||p.class==='rail'||
     p.class==='transit'||p.surface==='unpaved'||p.subclass==='pedestrian')return 5;
  return width>=11?1:width>=8.5?2:width>=5?3:4;
}

// Iterate a narrow strip around each segment, even on long diagonals.
// The minimum signed distance joins carriageways at intersections. Never
// draw shoulders across another street or connect two unconnected ways.
function segment(pixels,size,ppm,x,y,X,Y,half,kind,start,kerb) {
  const dx=X-x,dy=Y-y,len2=dx*dx+dy*dy;
  if(!len2)return start;
  const len=Math.sqrt(len2),metres=len/ppm;
  const radius=(half+6)*ppm;
  const left=Math.max(0,Math.ceil(Math.min(x,X)-radius)),right=Math.min(size-1,Math.floor(Math.max(x,X)+radius));
  const top=Math.max(0,Math.ceil(Math.min(y,Y)-radius)),bottom=Math.min(size-1,Math.floor(Math.max(y,Y)+radius));
  if(left>right||top>bottom)return start+metres;
  const m=dy?dx/dy:0,pad=dy?radius*len/Math.abs(dy):Infinity;
  for(let row=top;row<=bottom;row++) {
    const v=row-y,middle=x+m*v;
    const a=Math.max(left,Math.ceil(middle-pad)),b=Math.min(right,Math.floor(middle+pad));
    for(let col=a;col<=b;col++) {
      const u=col-x;
      const t=Math.max(0,Math.min(1,(u*dx+v*dy)/len2));
      const h=u-dx*t,k=v-dy*t,d=h*h+k*k;
      if(d>=radius*radius)continue;
      const r=Math.sqrt(d),rd=r/ppm-half;
      const red=encoded[Math.max(0,Math.min(1024,Math.round((6-rd)*(1024/14))))];
      const i=4*(row*size+col);
      // An opaque red plaza has coverage, not a distance to a road.
      // Preserve a surveyed carriageway and its native kerb across it.
      // An earlier street has a real class and keeps its nearer edge.
      if(red<=pixels[i] && !(kind<=4&&pixels[i+3]===255&&rd<2.6))continue;
      // The street shader already paints a sidewalk outside its edge.
      // A second parallel footway in that band must not change the
      // signed carriageway distance or turn lane paint into paving.
      if(kerb && pixels[i]>=kerb && pixels[i+3]!==5*32)continue;
      pixels[i]=red;
      pixels[i+3]=kind*32;
      if(rd<0) {
        // Centre dashes are sub-pixel in a 2–4 m cell. Store their
        // integrated coverage, preserving grass outside the carriageway.
        const paint=kind<=2&&r<1&&(start+metres*t)%12<4;
        pixels[i+1]=paint?encoded[Math.min(1024,Math.round((1-r)*ppm*205))]:0;
      }
    }
  }
  return start+metres;
}

export function streetField(pixels,size,ppm,lines,gutter=0) {
  const offset=gutter-.5;
  // Protect the native 2.6 m kerb and the adjacent bilinear samples.
  // Limit protection on coarser devices so separate paths survive.
  const radius=Math.min(4.1,Math.max(2.6,Math.SQRT2/ppm));
  const edge=encoded[Math.round((6-radius)*(1024/14))];
  for(const walks of [false,true])for(const [feature,width] of lines) {
    const p=feature.properties;
    if((p.class==='path'&&p.brunnel!=='bridge')!==walks)continue;
    const scale=(size-2*gutter)/feature.extent,kind=streetClass(feature.properties,width);
    for(const ring of feature.loadGeometry()) {
      if(ring.length<2)continue;
      let x=ring[0].x*scale+offset,y=ring[0].y*scale+offset,start=0;
      for(let i=1;i<ring.length;i++) {
        const X=ring[i].x*scale+offset,Y=ring[i].y*scale+offset;
        start=segment(pixels,size,ppm,x,y,X,Y,width*.5,kind,start,walks?edge:0);
        x=X;y=Y;
      }
    }
  }
}
