// The soft edge of a shadow without grain. three's PCF filter turns its five samples by a noise value per pixel; the sun's near
// cascade has 25 cm texels, so every surface in a half shadow (an engine cowl in a low sun) carried a pattern of dots that crawled
// with the camera. This filter weights a fixed block of 3 × 3 texels instead (a tent, from four bilinear compares placed so that
// the hardware does the weighting): the same width as before (radius 1.5), one sample less and no sine or cosine per pixel.
// ?grainshadows=1 keeps three's own (A/B). Node path: the same filter in TSL, src/world-sf/node/shadows.js. Import this before any
// module that copies the chunk.
import * as THREE from 'three';

const FROM = 'vec2 texelSize = vec2( 1.0 ) / shadowMapSize;', TO = ') * 0.2;';
const TENT = `vec2 mapSize = vec2( textureSize( shadowMap, 0 ) );
				vec2 texel = shadowCoord.xy * mapSize, corner = floor( texel + 0.5 ), f = texel + 0.5 - corner;
				vec2 w0 = 3.0 - 2.0 * f, w1 = 1.0 + 2.0 * f;
				vec2 a = ( corner - 1.5 + ( 2.0 - f ) / w0 ) / mapSize, b = ( corner + 0.5 + f / w1 ) / mapSize;
				shadow = (
					w0.x * w0.y * texture( shadowMap, vec3( a, shadowCoord.z ) ) +
					w1.x * w0.y * texture( shadowMap, vec3( b.x, a.y, shadowCoord.z ) ) +
					w0.x * w1.y * texture( shadowMap, vec3( a.x, b.y, shadowCoord.z ) ) +
					w1.x * w1.y * texture( shadowMap, vec3( b, shadowCoord.z ) )
				) / 16.0;`;

/** The chunk with the noise-turned samples of the 2D PCF filter replaced (three's own text if its shape is not the expected one). */
export function smoothShadows(chunk) {
  const i = chunk.indexOf(FROM), j = chunk.indexOf(TO, i);
  if (i < 0 || j < 0 || !chunk.slice(i, j).includes('vogelDiskSample( 4, 5, phi )') || j - i > 1200) return chunk;
  return chunk.slice(0, i) + TENT + chunk.slice(j + TO.length);
}
export const grainShadows = typeof location !== 'undefined' && new URLSearchParams(location.search).get('grainshadows') === '1';
if (!grainShadows) THREE.ShaderChunk.shadowmap_pars_fragment = smoothShadows(THREE.ShaderChunk.shadowmap_pars_fragment);
