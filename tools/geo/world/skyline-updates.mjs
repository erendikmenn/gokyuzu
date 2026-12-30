// A skyline page references the building order in its 8 × 8 street
// tiles. Re-rank every affected page from its final set of footprints.
// Rebuilding only changed cells would erase neighbouring silhouettes.
export function skylineParent(key) {
  const match=/^osm\/(0|[1-9]\d{0,4})-(0|[1-9]\d{0,4})$/.exec(key);
  if(!match || +match[1]>=16384 || +match[2]>=16384)throw Error('Bad footprint cell '+key);
  return 'skyline52/'+(match[1]>>3)+'-'+(match[2]>>3);
}
export function skylineUpdates(index,changes) {
  const groups=new Set();
  for(const replacements of changes)for(const [key,pair] of Object.entries(replacements)) {
    const parent=skylineParent(key);
    const row=index[key],wanted=pair?.[1];
    if(!Array.isArray(row)||row.length!==3 || !Array.isArray(wanted)||wanted.length!==3||
       wanted.some((v,i)=>v!==row[i]))throw Error('Stale footprint range '+key);
    groups.add(parent);
  }
  if(!groups.size)throw Error('No skyline pages to update');
  const keys=Object.keys(index).filter(k=>k.startsWith('osm/')&&groups.has(skylineParent(k)));
  return {groups:[...groups].sort(),cells:Object.fromEntries(keys.map(key=>[key,index[key]]))};
}
