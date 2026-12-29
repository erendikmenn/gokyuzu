// The sky PMREM has a dark, flat lower hemisphere. From an aircraft a
// vertical pane mostly sees that ground, even in the middle of a city.
// Supply the missing street-facing light *before* Standard applies its
// diffuse albedo, metalness, roughness and Fresnel, then the shared haze.
const daylight = /* glsl */`
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM ) && NUM_SUN_LIGHTS > 0
{
  vec3 up = viewMatrix[1].xyz;
  if (abs(dot(nonPerturbedNormal, up)) < 0.01) {
    // Unwrapped facade V rises from the local street, including on hills.
    // Four repeats are about 30 m. Keep contact at the foot of the wall.
    float h = max(vFacade.y, 0.0);
    float aboveBase = saturate(h);
    float openSky = h / (h + 4.0);
    vec3 sky = iblIrradiance;

    // Model 20% reflectance opposite, thinning out with height. Only a
    // fraction of the cosine-weighted hemisphere sees this sunlit wall.
    vec3 bounce = sunLights[0].color * (envMapIntensity * (0.2 - 0.1 * openSky));
    float opposite = saturate(-dot(nonPerturbedNormal, sunLights[0].direction));
    iblIrradiance *= 0.86 + 0.22 * aboveBase + 0.48 * openSky;
    iblIrradiance += bounce * (0.2 * opposite * aboveBase);

    // The reflected skyline sinks below the horizon on the upper floors.
    // Keep the real sky and glints wherever they are brighter.
    vec3 ray = reflect(-geometryViewDir, geometryNormal);
    float belt = saturate(1.0 - 2.5 * pow2(dot(ray, up) + 0.34 * openSky));
    float lit = saturate(-dot(ray, sunLights[0].direction));
    vec3 street = (sky * (1.1 + openSky) + bounce * lit) * RECIPROCAL_PI;
    // The atlas encodes 0.25..1 per pane, zero on the opaque spandrels.
    float glass = saturate(4.0 * cityMat.b - 0.04) * (1.0 - material.roughness);
    radiance += max(street - radiance, vec3(0.0)) * (glass * belt * aboveBase * (0.4 + 0.45 * openSky));
  }
}
#endif
`;

// Replace the existing World day program for each atlas layout and LOD.
// A resident native city must never pick this up from three's cache.
export function applyCityDaylight(material) {
  const before=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    before.call(this,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>',
      '#include <lights_fragment_maps>'+daylight);
  };
  material.customProgramCacheKey=()=>'world-day-'+key;
}
