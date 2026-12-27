// Local test strip only. Supply its own runway ends to both the FDM and the
// avionics so a cockpit visit never needs a real map's navigation data.
export const world = {
  getGroundHeight: () => 0, isWater: () => false, getObstacleHeight: () => -Infinity,
  isOnRunway: (x, z) => Math.abs(x) < 32 && z < 128 && z > -3968, hitTest: () => null,
  runways: { magneticDeclination: 0, airports: [{ icao: 'TEST', name: 'Deneme pisti', elevation: 0, center: { x: 0, z: -1920 },
    runways: [{ id: '18/36', width: 64, elevation: 0, ends: [
      { ident: '36', x: 0, z: 128, headingTrue: 0 }, { ident: '18', x: 0, z: -3968, headingTrue: 180 },
    ] }],
  }] },
};
export const final = { x: 0, z: 4128, heading: 0, altitude: 4300 * Math.tan(Math.PI / 60), speed: 70 };
