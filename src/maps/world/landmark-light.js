import { sunTransmittance } from '../../world-sf/environment-atmosphere.js';

// The landmarks and the trees of the Paris park have their light baked into
// unlit vertex colours, tuned for the default sun, 20 degrees up. Buildings
// and ground around them take the live sun and sky, which fade and redden as
// the sun goes down. Scale the baked terms by the same loss.
const tuned=Math.sin(20*Math.PI/180),reference=sunTransmittance(30,tuned);
const full={sun:[1,1,1],sky:[1,1,1]};
// The light of the sky map on walls and roofs, measured in the game at 0, 1,
// 3, 6, 9, 12 and 20 degrees: what is left at the horizon, and how fast the
// rest comes back. Red lasts longest.
const horizon=[.29,.176,.145],rise=[3.3,2,1.2];

// Shares of red, green and blue, 1 from the default sun upward. y is the
// sine of the sun's elevation. A closed sky has its own brightness, whatever
// the sun does above it.
export function lowSun(y,cloud=0) {
  if(!(y<tuned)||cloud>0)return full;
  const low=Math.max(0,y),through=sunTransmittance(30,low);
  return {
    sun:through.map((v,i)=>Math.min(1,v/reference[i])),
    sky:horizon.map((v,i)=>1-(1-v)*(1-low/tuned)**rise[i]),
  };
}
