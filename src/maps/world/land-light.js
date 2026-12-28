// Indirect power is packed separately from the lamps. A dark road
// shoulder still receives the street's light without becoming a lamp.
export const landLight = /* glsl */`
vec3 surveyBounce(vec3 albedo, float spill) {
  vec3 moon=vec3(.019,.025,.041);
  vec3 bounce=spill*vec3(.213,.144,.071);
  vec3 base=min(albedo,vec3(.32))+.035;
  return base*(moon+bounce);
}
`;
