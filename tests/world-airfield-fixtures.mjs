// No renderer, audio, network or external assets in the model tests.
globalThis.document = {createElement:()=>({getContext:()=>({
  translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
  beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, fillText() {},
  measureText:text=>({width:text.length*43}),
})})};

// OurAirports samples allow testing startup without installing the archive.
// The full catalogue test additionally checks every generated coordinate.
export function sample(id) {
  const [lon,lat,aIdent,ax,ay,bIdent,bx,by,widthM,lengthM] = {
    SBGR:[-46.469954,-23.431274,'10L',-46.482548,-23.434059,'28R',-46.449203,-23.425043,45.11,3700],
    EGLL:[-.459909,51.470748,'09L',-.489439,51.47749,'27R',-.433227,51.477681,49.987,3901],
    LFPG:[2.554117,49.00896,'08L',2.55274,48.9957,'26R',2.61018,48.998798,45.11,4215],
    KJFK:[-73.779317,40.639447,'13R',-73.816704,40.648399,'31L',-73.771599,40.627899,60.96,4423],
  }[id];
  return {id,lon,lat,runways:[{a:{lon:ax,lat:ay},b:{lon:bx,lat:by},
    aIdent,bIdent,widthM,lengthM,geometry:'precise',surface:id==='KJFK'?'PEM':'ASP'}]};
}
