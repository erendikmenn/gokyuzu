// ?aircraft=<id>&spawn=<id> skips the menu. The start it names, or the map's own
// default. A start that the map does not offer this aircraft (a passenger stand
// for a fighter) also leaves the address: the loading screen and the saved
// flight read that again.
export function directStart({ map, spawns, runways }, aircraft, params, rewrite) {
  const id = params.get('spawn'), named = spawns.some((s) => s.id === id);
  const allowed = named && (!map.module?.linkedStart || map.module.linkedStart(spawns, runways.airports[0], aircraft, id));
  if (allowed) return id;
  const start = map.defaultSpawns?.[aircraft.id] || aircraft.defaultSpawn;
  if (named) { params.set('spawn', start); rewrite('?' + params); }
  return start;
}
