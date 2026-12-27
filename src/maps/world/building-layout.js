// A compact, editable placement record. The tile origin & true north are
// shared by the file. Values are local metres, clockwise degrees, and metres.
// Code is a family, never a colour, floor count or location.
export const types=['gable','hip','terrace','slab','shed','glass'];
export const columns='model,east_m,south_m,yaw_deg,width_m,depth_m,height_m,palette';
const round=n=>Math.round(n*100)/100 || 0;

export function placement(rings,scale,extent,height,key,lat,lon) {
  if (rings.length!==1 || rings[0].length<5 || rings[0].length>21) return;
  const points=rings[0];
  let u=0,v=0,length=0,area=0;
  for(let i=1;i<points.length;i++) {
    const p=points[i-1],q=points[i], dx=q.x-p.x,dy=q.y-p.y;
    area+=p.x*q.y-p.y*q.x;
    if(dx*dx+dy*dy>length) {u=dx;v=dy;length=u*u+v*v;}
  }
  if(length<1)return;
  length=Math.sqrt(length);u/=length;v/=length;
  let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
  for(const {x,y} of points) {
    const ns=x*u+y*v,ew=y*u-x*v;
    a=Math.min(a,ns); b=Math.max(b,ns); c=Math.min(c,ew); d=Math.max(d,ew);
  }
  const width=(b-a)*scale,depth=(d-c)*scale;
  // Leave courtyards, irregular blocks and narrow slivers on their real footprint.
  if(width<4||depth<3||height<3||Math.abs(area)<1.84*(b-a)*(d-c))return;
  const x=((a+b)*u-(c+d)*v-extent)/2*scale, z=((a+b)*v+(c+d)*u-extent)/2*scale;
  const large=width*depth>850;
  const med=lat>30&&lat<46&&lon>-11&&lon<45;
  const code=height>=42?5:height>17?3:large&&height<=13?4:
    height>10||width>26?2:depth>9?1:0;
  return [code,round(x),round(z),round(Math.atan2(v,u)*180/Math.PI),
    round(width),round(depth),round(height),(med?4:0)+(key%4)];
}

export function layoutCSV(houses) {
  const lines=[columns];
  for(let i=0;i<houses.length;i+=8) {
    const r=[types[houses[i]]];
    for(let j=1;j<8;j++) r.push(round(houses[i+j]));
    lines.push(r.join(','));
  }
  return lines.join('\n')+'\n';
}
export function parseLayout(text) {
  const lines=text.trim().split(/\r?\n/);
  if (lines.shift()!==columns || lines.length>8192) throw Error('Invalid placement header or count');
  const data=[];
  for(const row of lines) {
    const [id,...values]=row.split(','), a=values.map(Number), type=types.indexOf(id);
    if(type<0||a.length!==7||values.some(v=>!v.trim())||!a.every(Number.isFinite)||
      Math.abs(a[0])>1300||Math.abs(a[1])>1300||Math.abs(a[2])>360||
      a.slice(3,6).some(n=>n<=0||n>2600)||!Number.isInteger(a[6])||a[6]<0||a[6]>7) throw Error('Invalid placement');
    data.push(type,...a);
  }
  return new Float32Array(data);
}
