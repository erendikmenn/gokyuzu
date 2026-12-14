// WebGL daylight preview. Staging opts in via the embedded build stamp. A query also
// works on the development server so QA can hold aircraft, pose and time fixed.
export function chooseDaylight(query, target, night, node) {
  const look = query.get('look');
  const enabled = !night && !node && (look === 'cinema' || look === 'golden' || (!look && target === 'staging'));
  return { enabled, golden: enabled && look === 'golden', clouds: enabled && query.get('cumulus') !== '0' };
}

export function stagingTarget() {
  try { return JSON.parse(document.getElementById('gk-build')?.textContent || '{}').target; }
  catch { return null; }
}

export function cloudBudget(quality) {
  if (!quality || quality.deviceClass === 'software' || quality.deviceClass === 'phone' || quality.deviceClass === 'tablet' || quality.id === 'low') return 0;
  return quality.id === 'ultra' ? 1000 : quality.id === 'high' ? 780 : 512;
}
