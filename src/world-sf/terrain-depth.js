import * as THREE from 'three';
import { compressedTexture, uploadPicture } from '../core/gpu-bc.js';

// The country atlas devotes 1024² pixels to the Istanbul inset. The city
// already ships a 4096² bathymetry in its terrain grid. Pick one source
// for the existing samplers, keeping the same per-device mip policy.
export function coastInset(header, inset) {
  if (!inset || !header.depthBase || !header.depthInsets?.length) return null;
  const size = header.rootSize / 2 ** inset.level;
  const left = header.rootMinX + inset.i * size, top = header.rootMinZ + inset.j * size;
  return {
    assets: inset.base.replace(/terrain\/$/, ''),
    // The half-texel offset refers to the original 4096² even for the
    // downsampled phone packs, as in createTerrainShared.
    box:[left,top,size,size], uv:[0,0,4096,4096], size:4096, sand:0,
    use({x,z}, inside = false) {
      // Keep at least 16 km of native coverage while the next sheet loads.
      // Crossing the boundary and turning back must not reload both sheets.
      const margin = inside ? 16000 : 24000;
      return x >= left+margin && x <= left+size-margin && z >= top+margin && z <= top+size-margin;
    },
  };
}

export function waterFile(packs,size) {
  const png=size==='tiny' ? packs.waterDepthTiny || packs.waterDepthSmall : size==='small' ? packs.waterDepthSmall : null;
  return packs.depthWebp?.[size] || png || 'terrain/water_depth.png';
}

// Keep the source alive until both GPU jobs finish, even if one fails.
// Streaming into a live World scene uses the same per-frame upload bands
// as the ground pages, also on devices without a block encoder.
export async function depthTextures(ctx, bitmap, encoder, blue, stream) {
  const { renderer, playable } = ctx;
  if (!encoder) {
    if (stream && playable && !renderer.isWebGPURenderer)
      return {uDepthTex:await uploadPicture(renderer, bitmap, {}, true)};
    const texture = new THREE.Texture(bitmap);
    texture.flipY = false;   // row 0 is north
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    try { renderer.initTexture(texture); } catch { /* uploaded at first use */ }
    return {uDepthTex:texture};
  }
  const source = await uploadPicture(renderer, bitmap, {}, playable);
  const {width:w,height:h} = source.image, levels = Math.floor(Math.log2(Math.max(w,h))) + 1;
  const staged = {};
  async function write(kind, key, base) {
    const size = { w:w >> base, h:h >> base, levels:levels - base };
    const job = encoder.start(kind, [source], {...size,base,gentle:playable});
    try {
      await job.done;
      if (ctx.closed) return;
      staged[key] = compressedTexture(kind, size.w, size.h, size.levels, 0, encoder.family);
      job.copyTo(staged[key]);
    } finally { job.free(); }
  }
  try {
    const results = await Promise.allSettled([write('bc5','uDepthTex',0), blue && write('bc5blue','uDepthB',1)]);
    const failure = results.find(r => r.status === 'rejected');
    if (failure) {
      for (const texture of Object.values(staged)) texture.dispose();
      throw failure.reason;
    }
    return staged;
  } finally { source.dispose(); }
}

// Upload both depth/distance and the open-sea mask before exposing either
// one. An airport can unload or be selected again while the GPU is working.
export function replaceDepth(shared, staged, placeholder, keep) {
  const replaced = new Set();
  for (const [key,texture] of Object.entries(staged)) {
    if (keep) {
      replaced.add(shared[key].value);
      shared[key].value = texture;
    } else replaced.add(texture);
  }
  for (const texture of replaced) if (texture !== placeholder) {
    texture.dispose();
    texture.image?.close?.();
  }
}
