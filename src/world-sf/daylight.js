// WebGL daylight preview. Staging opts in via the embedded build stamp. A query also
// works on the development server so QA can hold aircraft, pose and time fixed.
export function chooseDaylight(query, target, night, node) {
  const look = query.get('look');
  const enabled = !night && !node && (look === 'cinema' || look === 'golden' || (!look && target === 'staging'));
  return { enabled, golden: enabled && look === 'golden' };
}

export function stagingTarget() {
  try { return JSON.parse(document.getElementById('gk-build')?.textContent || '{}').target; }
  catch { return null; }
}
