// DHMİ AIP AD 2.12 and 2.20. In normal civil operation, the second
// pavement is a taxiway while the first is active. Do not infer usage
// from parallel geometry, or reinstate a spare strip for flight planning.
const civil = {
  LTBJ: ['16L/34R','16R/34L'],
  LTDB: ['03R/21L','03L/21R'],
  LTFE: ['10L/28R','10R/28L'],
};
const matches=(r,pair)=>r?.ends?.length===2 && pair.split('/').every(id=>r.ends.some(e=>e.ident===id));

export function parallelTaxi(icao,runways,grid,utm) {
  if(!Object.hasOwn(civil,icao))return;
  const [active,spare]=civil[icao];
  const airport=runways.airports.find(a=>a.icao===icao);
  const strip=airport?.runways.find(r=>matches(r,spare));
  if(!(strip?.width>=45))return;
  return (paths,field)=>{
    if(!paths.length || field?.icao!==icao || field.runways?.length!==1 ||
        !matches(field.runways[0],active))return paths;
    // Use the rendered runway's actual endpoints. The world origin can
    // change between reserving a bay and fetching the airport's taxi chart.
    const [a,b]=strip.ends.map(e=>{
      const {lon,lat}=grid.point(e.x,e.z),[x,n]=utm.fwd(lon,lat);
      return {x,z:-n};
    });
    const x=b.x-a.x,z=b.z-a.z,len=Math.hypot(x,z);
    if(!(len>=2900 && len<=3550))return paths;
    const dx=x/len,dz=z/len;
    const junctions=[];
    // Çukurova has an offset of up to 4.03 m between the local bake and
    // the recorded taxiway endpoints. Use the measured junctions where
    // available, never the apparent crossing of two uninterrupted lines.
    for(const line of paths) {
      if(line.apronExit || line.length<2)continue;
      for(const p of [line[0],line.at(-1)]) {
        const s=(p.x-a.x)*dx+(p.z-a.z)*dz;
        if(s<0 || s>len || Math.abs((p.x-a.x)*dz-(p.z-a.z)*dx)>4.2)continue;
        junctions.push({s,p});
      }
    }
    junctions.sort((a,b)=>a.s-b.s);
    if(junctions.length<2 || junctions.at(-1).s-junctions[0].s<1000)return paths;
    const lane=[];
    for(const {p} of junctions) {
      const prev=lane.at(-1);
      if(prev && Math.hypot(p.x-prev.x,p.z-prev.z)<1.2)continue;
      lane.push(p);
    }
    lane.parallel={px:a.x,pz:a.z,dx,dz};
    return [...paths,lane];
  };
}
