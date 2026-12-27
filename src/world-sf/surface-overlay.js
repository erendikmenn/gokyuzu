// Visual only. Use each game's own projection rather than assuming east remains parallel to UTM X.
import { Vector4 } from 'three';
import { localToLonLat } from '../geo.js';
import { createSurfaceLayer, surfaceShader } from '../maps/world/surface-layer.js';

export function createOverlay(renderer, shared) {
  const surface = createSurfaceLayer(renderer, shared);
  const axes = new Vector4();
  let gx, gz, origin;
  function update({x,y,z}, dt) {
    const point = localToLonLat(x,z);
    if (gx === undefined || Math.abs(gx-x)+Math.abs(gz-z)>400) {
      const east = localToLonLat(x+100,z), south = localToLonLat(x,z+100);
      axes.set((east.lon-point.lon)/100,(south.lon-point.lon)/100,
        (east.lat-point.lat)/100,(south.lat-point.lat)/100);
      gx=x; gz=z; origin=point;
    }
    point.altitudeM = y;
    surface.update(point,dt,gx,gz,axes,origin);
  }
  function patch(shader) {
    const marker = 'float texels = length(fwidth(vSfUv * 512.0));';
    const sample = `
      float aerialRange = length(cameraPosition-vSfWorld);
      if (aerialRange < 13500. && img.a > .06) {
        vec2 uvWorld = geoAt(vSfWorld.xz);
        vec3 tint = terrainColor(img.rgb,uvWorld,aerialRange);
        float blendLand = smoothstep(.16,.92,img.a)*(1.-smoothstep(7200.,13500.,aerialRange));
        img.rgb = mix(img.rgb,tint,.94*blendLand);
      }
    `;
    shader.fragmentShader = surfaceShader + shader.fragmentShader.replace(marker,sample+marker);
  }
  return { patch, update, dispose:surface.dispose };
}
