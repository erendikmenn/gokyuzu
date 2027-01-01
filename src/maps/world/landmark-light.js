import { sunTransmittance } from '../../world-sf/environment-atmosphere.js';

// The landmarks, and the trees, bridge and boats of the Paris park, have their
// light baked into unlit vertex colours, tuned for the default sun, 20 degrees up. Buildings
// and ground around them take the live sun and sky, which fade and redden as
// the sun goes down. Scale the baked terms by the same loss.
const tuned=Math.sin(20*Math.PI/180),reference=sunTransmittance(30,tuned);
const all=[1,1,1],full={sun:all,sky:all,roof:1,level:all};
// The light of the sky map on a wall, measured in the game at 0, 1, 3, 6, 9,
// 12 and 20 degrees: what is left at the horizon, and how fast the rest comes
// back. Red lasts longest.
const horizon=[.29,.176,.145],rise=[3.3,2,1.2];

// Shares of red, green and blue, 1 from the default sun upward. y is the
// sine of the sun's elevation. A closed sky has its own brightness, whatever
// the sun does above it.
//   sun    the direct term
//   sky    the sky term of a wall
//   roof   the sky term of a level roof, one number. By day that term is
//          nearly three times the light of the sky map and stands in for a
//          part of the sun, so it goes down with the sun, without its colour.
//   level  all the light on level ground
export function lowSun(y,cloud=0) {
  // (the sine of a normalised direction can be off in its last bit)
  if(!(y<tuned-1e-9)||cloud>0)return full;
  const low=Math.max(0,y),height=low/tuned,through=sunTransmittance(30,low);
  const sun=through.map((v,i)=>Math.min(1,v/reference[i]));
  const sky=horizon.map((v,i)=>1-(1-v)*(1-height)**rise[i]);
  return {sun,sky,roof:.07+.93*height,level:sun.map((v,i)=>.75*height*v+.25*sky[i])};
}
