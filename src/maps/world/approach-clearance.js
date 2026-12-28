// A straight-in practice start is a simulator convenience. Some valleys do
// not have an unobstructed nine kilometre extension of the runway centreline.
// Test both wings against the same settled height field used for collisions.
export function practiceStart(spawn, terrain) {
  if (!spawn.final || !spawn.finalAxis) return spawn;
  const {dx,dz,slope}=spawn.finalAxis;
  const at=(advance,offset=0)=>({
    x:spawn.x+advance*dx-offset*dz, z:spawn.z+advance*dz+offset*dx,
    altitude:spawn.altitude-advance*slope
  });
  let obstruction=-1, unknown=false;
  for(let i=0;i<=8200;i+=40) {
    for(const side of [-36,0,36]) {
      const {x,z,altitude}=at(i,side);
      const h=terrain.getHeight(x,z);
      if(!Number.isFinite(h) || terrain.levelAt(x,z)<1)unknown=true;
      // Reserve additional height for bank near the start and taper towards
      // the threshold. Do not change any sampled elevation or flatten hills.
      if(!Number.isFinite(h) || altitude-h<Math.min(85,(9000-i)*.027))obstruction=i;
    }
  }
  const advance=Math.max(unknown?2000:0,obstruction<0?0:Math.ceil((obstruction+400)/500)*500);
  if(!advance)return spawn;
  if(advance<=6500)return {...spawn,...at(advance)};
  // No credible straight segment. Start above the terrain, outside the
  // simulated glide path, rather than inside a mountain on every reset.
  let peak=spawn.altitude;
  for(let d=0;d<=3000;d+=40)for(const offset of [-36,0,36]){
    const p=at(d,offset),h=terrain.getHeight(p.x,p.z);
    if(Number.isFinite(h))peak=Math.max(peak,h+255);
  }
  return {...spawn,altitude:peak,highStart:true};
}
