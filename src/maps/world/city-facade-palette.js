// The OMT building layer usually keeps only colour and the two heights.
// Other extracts can retain the OSM material and use. Do not infer these
// from a city, an MVT feature id or the order of polygons in a feature.
const colours=new Map(Object.entries({
  white:0xffffff,whitesmoke:0xf5f5f5,black:0x000000,grey:0x808080,
  lightgrey:0xd3d3d3,darkgrey:0xa9a9a9,silver:0xc0c0c0,beige:0xf5f5dc,
  ivory:0xfffff0,cream:0xfffdd0,tan:0xd2b48c,brown:0xa52a2a,red:0xff0000,
  yellow:0xffff00,orange:0xffa500,blue:0x0000ff,lightblue:0xadd8e6,
  skyblue:0x87ceeb,teal:0x008080,green:0x008000,honeydew:0xf0fff0,cornsilk:0xfff8dc,
}));
function rgb(value) {
  const s=value.trim().toLowerCase();
  let c;
  if(/^#[0-9a-f]{6}$/.test(s))c=parseInt(s.slice(1),16);
  else if(/^#[0-9a-f]{3}$/.test(s))c=parseInt(s.slice(1).replace(/./g,'$&$&'),16);
  else c=colours.get(s.replace(/[_ ]/g,'').replace('gray','grey'));
  if(c!==undefined)return [c>>16,c>>8&255,c&255];
}

// aTint multiplies the *linear* albedo through the atlas paint mask. Keep
// detail in charcoal, allow for the off-white substrate and leave the
// glazing alone. A glass colour must select the glass itself (mask zero).
const shade=Uint8Array.from({length:256},(_,v)=>Math.min(255,Math.round(38+207*(v/220)**1.8)));
const tint=([r,g,b])=>[shade[r],shade[g],shade[b]];
// The colours of a tower of unknown finish.
export const mineral=[[232,224,208],[208,215,219],[190,182,167],[246,243,231],
  [166,165,159],[212,193,171],[186,201,211],[233,233,226]];
const glass=['glass_blue','glass_sky','glass_dark','glass_green'];
const lattice=['piers_light','grid_precast','ribbon_light'];
const masonry=['deco_stone','grid_precast','office_stone'];

export function towerFinish(tags,kind,height,key,fallback) {
  const material=String(tags['building:material']||tags['facade:material']||tags.material||'').trim().toLowerCase();
  const raw=tags['building:colour']||tags['building:color']||tags.colour||tags.color;
  let colour,trim;
  if(typeof raw==='string'&&raw.length<80) {
    if(raw.includes(';'))[colour,trim]=raw.split(';',2).map(rgb);
    else colour=rgb(raw);
  }
  const home=/^(apartments|residential|dormitory|condominium)$/.test(kind);
  const [r,g,b]=colour||[0,0,0],level=(r+2*g+b)/4;
  const blue=b-r>15&&b>=g,green=g-r>13&&g>b;
  // Related parts with the same recorded finish get the same pattern,
  // even on either side of a tile boundary.
  const variant=colour?r+3*g+7*b:key>>>9;
  let wall=fallback;
  if(material&&/^(glass|mirrored_glass|glass_panels|curtain_wall)$/.test(material)) {
    wall=home?'glass_res':!colour?glass[variant%4]:level<62?'glass_dark':
      green?'glass_green':level>155?'glass_sky':'glass_blue';
  } else if(material&&/^(brick|bricks|brickwork)$/.test(material)) {
    wall=home?'apartment_brick':colour?'deco_stone':'office_granite';
  } else if(material&&/^(stone|limestone|sandstone|granite|marble)$/.test(material)) {
    wall=colour?masonry[variant%2]:material==='granite'?'office_granite':masonry[variant%3];
  } else if(material&&/^(concrete|concrete_panels|precast_concrete|metal|aluminium|steel)$/.test(material)) {
    wall=home?'modern_midrise':lattice[variant%3];
  } else if(home) {
    if(blue||green)wall='glass_res';
    else if(colour)wall=level>160?'modern_midrise':'highrise_res';
    else if(height>68&&fallback==='apartment_stucco')wall='highrise_res';
  } else if(colour) {
    wall=level<45?'glass_dark':blue?(level>153?'glass_sky':'glass_blue'):
      green?'glass_green':r-b>21?masonry[variant%2]:lattice[variant%3];
  } else if(height>68&&fallback==='apartment_stucco')wall='highrise_res';
  return {wall,tint:colour?tint(colour):mineral[(key>>>13)%mineral.length],
    trim:trim&&tint(trim),material,painted:!!colour};
}
