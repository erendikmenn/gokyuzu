// Same bounds as data/{ist,sf}/region.json and the World archive packer.
// Keep these small constants available before either full module has loaded.
export const nativeCities=[
  ['ist',[28.62,40.82,29.40,41.37]],
  ['sf',[-122.56,37.55,-122.14,37.87]],
];
const col=lon=>Math.floor((lon+180)/360*16384);
const row=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*8192);
const cells=nativeCities.map(([, [w,s,e,n]])=>[col(w),row(n),col(e),row(s)]);
export function nativeCell(x,y) {
  for(const box of cells) if(x>=box[0] && y>=box[1] && x<=box[2] && y<=box[3])return true;
  return false;
}
export function nativeVector(id) {
  if(!id.startsWith('osm/'))return false;
  const dash=id.indexOf('-',4);
  return dash>4 && nativeCell(Number(id.slice(4,dash)),Number(id.slice(dash+1)));
}
