// Bound retained CPU plans separately from the view-dependent GPU prefix.
// Preserve the same ranked outlines and heights at every level of detail.
export function cityProfile(quality) {
  if(quality?.deviceClass==='software')return 'software';
  if(quality?.id==='low'||quality?.id==='medium')return quality.id;
  return 'high';
}
export function vertexBudget(compact,profile) {
  if(profile==='software')return 36000;
  if(compact)return 65535;
  if(profile==='low')return 96000;
  if(profile==='medium')return 180000;
  return 360000;
}
