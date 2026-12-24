// The big drawing changes in one place, so that each can be taken from one family of cards without touching its code: a family whose players'
// records show a change slower or wrong gets a line in OFF, everything else stays as it is.
//   name       what it is                                                                        its own address switch
//   depth      reversed z in a floating point depth buffer (float-depth-target.js)               ?depth=log
//   order      what is near is drawn first, the ground and the sky last (environment-atmosphere.js) ?order=0
//   terrain    all terrain tiles in a few draws (terrain-batch.js)                               ?terrainbatch=0
//   bc         pictures become compressed blocks on the card (gpu-bc.js)                         ?bc=0
//   flat       flat values from a triangle's first corner (renderer-backend.js firstVertexFlat)  ?flat=last
//   half       the cockpit's large displays at half size behind Direct3D 11 (main.js)            only ?off=half
//   cardtime   the card's measured time decides about pixels and the frame rate (card-time.js)   ?cardtime=0
//   lights     the lights go to each program once a picture (light-uniforms.js)                 ?once=0
//   parts      an aircraft's moving parts in one draw per material (rig-draw-batch.js)           ?acbatch=0
//   lamps      an aircraft's lamps in one draw (rig-lamps.js)                                   ?lamps=0
//   middle     landmarks at middle distance in a few draws (landmarks.js, landmark-batch.js)    ?lmmid=0
//   decode     a worker decodes the downloaded pictures (bitmap.js)                             ?decode=page
//   link       programs begin to link while the world still downloads (main.js)                 ?link=0
//   halves     the city's layer numbers as half floats behind Direct3D 11 (city_material.js)     only ?off=halves
//   first      the full aircraft and the cockpit are drawn once unseen before they show (first-draw.js) ?first=0
//   cast       an aircraft's shadow copies are written in one go (rig-shadow-batch.js, shadow-proxy.js; Radeon and GeForce on Windows, gpu-device.js) ?cast=0
//   steps      a cockpit that arrives in flight is made ready a piece a frame (main.js; the same cards)     ?steps=0
//   pines      the fire's wood in plain paint on cards cut to the trees (rescue/pines.js)      ?pines=0 (as on 24 December 2026: that wood)
//   twice      that wood drawn twice, first how near, then only what is seen                   ?pines=once
// ?off=depth,order turns any of them off by hand, ?off=none ignores the table (to see what a card on the list would do with everything on).
// Intel's cards run everything below without a measurement of our own (none at hand, 23 December 2026): AMD's integrated card and a GeForce or an
// M4 gained from each. Their players' records decide.

export const NAMES = ['depth', 'order', 'terrain', 'bc', 'flat', 'half', 'cardtime', 'lights', 'parts', 'lamps', 'middle', 'decode', 'link', 'halves', 'first', 'cast', 'steps', 'pines', 'twice'];

/** { gpu: a pattern for the card's name, os: optional, off: names, why: the record that says so }, for example
 *  { gpu: /Intel.*(UHD|HD) Graphics/i, os: 'windows', off: ['depth'], why: '…' } */
export const OFF = [
  // (an Apple chip finds out what is seen, tile by tile, before it paints. M4, High, 1080p, the fire's wood: 5.25, 5.18, 5.18 ms with two passes, 5.11, 4.97 with
  // one; a last run of the one and of the live version came while the machine was slow, 6.7 ms both, and is not counted)
  { gpu: /Apple/i, off: ['twice'], why: 'M4, 24 December 2026: some 0.15 ms slower' },
];

/** Is this change off for the device (gpu-device.js detectDevice: gpu, os)? */
export function switchedOff(name, device, { table = OFF, search = typeof location === 'undefined' ? '' : location.search } = {}) {
  const hand = new URLSearchParams(search).get('off');
  if (hand !== null) return hand.split(',').includes(name);
  return !!device && table.some((r) => r.off.includes(name) && r.gpu.test(device.gpu || '') && (!r.os || r.os === device.os));
}
