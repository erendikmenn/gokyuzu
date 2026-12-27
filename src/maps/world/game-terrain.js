// The game keeps its east / up / south frame. Only the streamed relief grid
// follows the camera. The pavement and the flight model stay in map metres.
import * as THREE from 'three';
import { gameCity } from './game-city.js';
import { createWorldFloor } from './surface-view.js';
import { runwaySurface } from './runway-surface.js';

const { clamp, lerp, smoothstep, euclideanModulo: mod } = THREE.MathUtils;

// Keep the exact buffers uploaded by relief.js, with the same nine-slot
// lifetime. No second fetch, decoder, GPU readback or global renderer hook.
function heightUploads(renderer) {
  const tiles = [], summits = new WeakMap();
  const heightRenderer = {
    capabilities: renderer.capabilities,
    initTexture: texture => renderer.initTexture(texture),
    copyTextureToTexture(src, dest, region, offset) {
      renderer.copyTextureToTexture(src, dest, region, offset);
      const { data, width } = src.image;
      if (dest.isDataArrayTexture) {
        tiles[offset.z] = data;
      } else {
        // summit-layer uploads RGBA in bands. Only RG encodes elevation.
        if (!offset.y) summits.set(dest, new Uint16Array(width * dest.image.height));
        const codes = summits.get(dest);
        for (let i = 0; i < data.length; i += 4) codes[offset.y * width + i / 4] = data[i] * 256 + data[i + 1];
      }
    },
  };
  return { heightRenderer, tiles, summits };
}

function bilinear(data, w, h, x, y, decode, repeat = false) {
  y = clamp(y, 0, h - 1);
  x = repeat ? mod(x, w) : clamp(x, 0, w - 1);
  const i = Math.floor(x), j = Math.floor(y), next = i + 1 < w ? i + 1 : repeat ? 0 : i;
  const row = k => lerp(decode(data[k * w + i]), decode(data[k * w + next]), x - i);
  return lerp(row(j), row(Math.min(h - 1, j + 1)), y - j);
}

const code = v => v;
// Mirror reliefVertex's texel centres, slot validity, neighbouring edge
// fades and summit blend, including while the overview is still loading.
function reliefSampler(u, { tiles, summits }) {
  const cells = u.uRelief.value;
  function fade(x, y) {
    x = mod(x, 360);
    const c = cells[x % 3 + 3 * (y % 3)];
    return c && c.x === x && c.y === y ? smoothstep(c.z, 0, 1) : 0;
  }
  return ({ lon, lat }, levelOnly = false) => {
    const x = mod(lon + 180, 360), y = clamp(90 - lat, 0, 180);
    const i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
    let f = fade(i, j), h = 0;
    const ex = Math.min(s, 1 - s), ey = Math.min(t, 1 - t);
    if (ex < .004) f *= lerp(fade(i + Math.sign(s - .5), j), 1, smoothstep(ex, 0, .004));
    if (ey < .004) f *= lerp(fade(i, j + Math.sign(t - .5)), 1, smoothstep(ey, 0, .004));
    if (!levelOnly && f < 1 && u.uGlobalFade.value) {
      const { data, width, height } = u.uGlobalHeight.value.image;
      const raw = bilinear(data, width, height, x * width / 360 - .5, y * height / 180 - .5, code, true);
      h = 9000 * (raw / 255) ** 2 * u.uGlobalFade.value;
    }
    if (!levelOnly && f > 0) {
      const data = tiles[i % 3 + 3 * (j % 3)];
      const m = bilinear(data, 1200, 1200, s * 1200, t * 1200, THREE.DataUtils.fromHalfFloat);
      if (Number.isFinite(m)) h = lerp(h, m, f);
    }
    const peak = u.uPeakArea.value;
    if (peak.w > 0) {
      const whole = u.uGeoWhole.value;
      const a = (x - whole.x - peak.x) * peak.z, b = (y - whole.y - peak.y) * peak.z;
      const edge = .5 - Math.max(Math.abs(a), Math.abs(b));
      const blend = smoothstep(edge, 0, .13) * peak.w;
      if (levelOnly && blend === 1) return 3;
      if (!levelOnly && blend > 0) {
        const texture = u.uPeak.value, n = texture.image.width;
        const raw = bilinear(summits.get(texture), n, n, (a + .5) * n - .5, (b + .5) * n - .5, code);
        h = lerp(h, raw - 500, blend);
      }
    }
    // HUD look-ahead and cruise checks only use fully established coverage.
    if (levelOnly) return f === 1 ? 2 : u.uGlobalFade.value === 1 ? 0 : -1;
    return clamp(h, -450, u.uHeadroom.value);
  };
}

// Use the very same endpoints as composeQueries. A rounded heading or a
// reported length can put the far threshold metres away from the wheels.
function airfield(object, field, airports) {
  const airport = airports.find(a => a.icao === field?.id) || airports[0];
  if (!airport?.runways.length) return null;
  const elevation = airport.elevation ?? field?.elevationM ?? airport.runways[0].elevation ?? 0;
  const ends = airport.runways.flatMap(r => r.ends);
  const x = (Math.min(...ends.map(e => e.x)) + Math.max(...ends.map(e => e.x))) / 2;
  const z = (Math.min(...ends.map(e => e.z)) + Math.max(...ends.map(e => e.z))) / 2;
  let radius = 0;
  for (const { width, ends } of airport.runways) {
    const [a, b] = ends, dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz), heading = Math.atan2(dx, -dz);
    const origin = field?.runways?.find(r => r.aIdent === a.ident && r.bIdent === b.ident)?.a;
    const surface = runwaySurface({ field, origin, width, length, elevation, ends, heading, margin: 100, extension: 300 });
    surface.name = airport.icao + ' ' + a.ident + '/' + b.ident;
    surface.position.set(a.x, elevation, a.z);
    object.add(surface);
    for (const e of ends) radius = Math.max(radius, Math.hypot(e.x - x, e.z - z) + width / 2 + 450);
  }
  return { x, z, elevation, radius };
}

export function createGameTerrain({ renderer, map, runways, focus, nightK }) {
  const object = new THREE.Group();
  object.name = 'world-terrain';
  const uploads = heightUploads(renderer);
  const floor = createWorldFloor(renderer, object, 0, null, uploads);
  floor.setNight(nightK > .5);
  const sample = reliefSampler(floor.mesh.material.uniforms, uploads);
  const field = airfield(object, map.field, runways.airports);
  const local = new THREE.Vector4();
  const utm = map.utm || map.module.utm;
  const city=gameCity(object,utm,getHeight,(x,z)=>field?.excludes?.(x,z),nightK>.5,floor.stats);
  uploads.onCity=city.install;
  const distance = (x, z) => field ? Math.hypot(x - field.x, z - field.z) - field.radius : Infinity;
  function getHeight(x, z) {
    const d = distance(x, z);
    if (d <= 0) return field.elevation;
    const h = sample(utm.inv(x, -z));
    return d >= 1800 ? h : lerp(field.elevation, h, smoothstep(d, 0, 1800));
  }
  function levelAt(x, z) {
    return distance(x, z) <= 0 ? 2 : sample(utm.inv(x, -z), true);
  }
  function move({ x, y, z }, dt) {
    const point = { ...utm.inv(x, -z), x, z, altitudeM: y ?? field?.elevation ?? 0 };
    // Keep the satellite a little below the feathered grass and pavement.
    if (field) local.set(field.x - x, field.z - z, field.elevation - .35, field.radius);
    floor.update(point, dt, field && local);
    city.update(point,dt);
  }
  move(focus, 0);
  // Deliberately no tree/const query: the worker cannot mirror streamed DEMs.
  // The normal main-thread host runs composeQueries against this same surface.
  return {
    object, stats: floor.stats, getHeight, levelAt,
    // No separate water mask in the WorldDEM stream. A missing tile or
    // a sea-level airport must not be interpreted as a ditching.
    isWater: (x, z) => distance(x, z) > 0 && getHeight(x, z) === 0 && levelAt(x, z) >= 0,
    update(dt, cam) { move(cam.position, dt); },
    dispose() {
      floor.dispose(); city.dispose();
      uploads.tiles.length = 0;
      const resources = new Set();
      object.traverse(o => {
        if (o.isInstancedMesh) resources.add(o);
        if (o.geometry) resources.add(o.geometry);
        if (o.material) {
          resources.add(o.material);
          for (const value of Object.values(o.material)) if (value?.isTexture) resources.add(value);
        }
      });
      for (const resource of resources) resource.dispose();
      object.removeFromParent();
    },
  };
}
