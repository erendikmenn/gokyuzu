// One colour texture at a time. The coast mask, geometry, collision, city and
// aircraft are untouched. Coordinates are game metres on the Türkiye grid.
import * as THREE from 'three';

export const sites = [
  { id: 'oludeniz', x: 21504, z: 494592 },
  { id: 'fethiye', x: 21504, z: 486400 },
];
const side = 4096;
function distance(site, p) {
  return Math.hypot(p.x-site.x-side/2, p.z-site.z-side/2, p.y);
}

export function siteAt(p, active) {
  const nearest = distance(sites[0], p) <= distance(sites[1], p) ? sites[0] : sites[1];
  if (active && distance(active,p) <= distance(nearest,p) + 380 && distance(active,p) < 7900) return active;
  return distance(nearest,p) < 6200 ? nearest : null;
}

const sample = `
  vec2 lagoonUV = (vSfWorld.xz - uLagoonOrigin) / 4096.;
  vec2 edge = min(lagoonUV, 1. - lagoonUV);
  float nearCoast = smoothstep(.0, .08, min(edge.x, edge.y))
    * (1. - smoothstep(2700., 4950., length(cameraPosition-vSfWorld))) * uLagoonBlend;
  // Narrow the transition at magnification without moving the .5 coast contour.
  float shoreAA = smoothstep(.03,.44, fwidth(img.a));
  img.a = mix(img.a, smoothstep(.26,.74,img.a), nearCoast*(1.-shoreAA));
  float coverage = nearCoast * smoothstep(.32,.96,img.a);
  vec2 dxLagoon = dFdx(lagoonUV), dyLagoon = dFdy(lagoonUV);
  if (coverage > .0) {
    vec3 detail = textureGrad(uLagoon, lagoonUV, dxLagoon, dyLagoon).rgb;
    img.rgb = mix(img.rgb, detail, coverage*.95);
  }
`;
const shoals = `
    // Colour only. Keep the original depth samples and the land/water mask.
    float shoal = (1.0-smoothstep(0.,140.,shoreDist))*(1.0-smoothstep(2.,16.,depth));
    wcol = mix(wcol, vec3(.020,.330,.320), nearCoast*shoal*.65);
`;

function patch(shader) {
  const marker = 'float texels = length(fwidth(vSfUv * 512.0));';
  const water = 'vec2 slope = sfWaveSlope(';
  shader.fragmentShader = 'uniform sampler2D uLagoon;\nuniform float uLagoonBlend;\nuniform vec2 uLagoonOrigin;\n' +
    shader.fragmentShader.replace(marker, sample + marker).replace(water, shoals + water);
}

export function createLagoon(shared, embedded) {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const tex = shared.uLagoon = { value: blank };
  const origin = shared.uLagoonOrigin = { value: new THREE.Vector2() };
  const blend = shared.uLagoonBlend = { value: 0 };
  let current, task, stop = false;
  function unload() {
    task?.abort();
    task = current = null;
    blend.value = 0;
    if (tex.value !== blank) {
      tex.value.image?.close?.();
      tex.value.dispose();
      tex.value = blank;
    }
  }
  async function stream(site) {
    current = site;
    task = new AbortController();
    const { signal } = task;
    try {
      const url = new URL('../../assets/lagoon/' + site.id + '.webp', import.meta.url);
      const r = embedded ? new Response(embedded(site.id)) : await fetch(url, {signal});
      if (!r.ok) throw new Error('Missing terrain asset ' + site.id);
      const bmp = await createImageBitmap(await r.blob(), {colorSpaceConversion:'none'});
      if (signal.aborted) { bmp.close(); return; }
      const t = new THREE.Texture(bmp);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      origin.value.set(site.x, site.z);
      tex.value = t;
    } catch (e) {
      if (!signal.aborted) console.warn('Yerel renk katmanı kullanılamıyor', e);
    }
  }
  function update(p, dt) {
    if (stop) return;
    const site = siteAt(p, current);
    if (site !== current && (site || current)) {
      unload();
      if (site) stream(site);
    }
    if (tex.value !== blank) blend.value = Math.min(1, blend.value + dt*2);
  }
  return { update, patch, dispose() { stop = true; unload(); blank.dispose(); } };
}
