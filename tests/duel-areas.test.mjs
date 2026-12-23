import { strict as assert } from 'node:assert';
import { buildSpawns } from '../src/maps/tr.js';
import { arenaChoice } from '../src/duel/areas.js';

for(const city of ['IST','ANK','IZM']) {
  const ref=buildSpawns().find(s=>s.city===city);
  for(const key of [city.toLowerCase(),city,'TR-AIR-'+city]) {
    const match=arenaChoice('tr','kaan','hard',key);
    assert.equal(match.map,'tr');
    assert.equal(match.aircraftId,'kaan');
    assert.equal(match.level,'hard');
    assert.equal(match.spawn.id,ref.id);
    assert.equal(match.spawn.x,ref.x);
    assert.equal(match.spawn.z,ref.z);
    assert.equal(match.spawn.heading,ref.heading);
    assert.ok(match.spawn.altitude>ref.altitude+700);
  }
}
assert.equal(arenaChoice('tr','f35').spawnId,'TR-AIR-IZM');
assert.equal(arenaChoice('tr','kaan','easy','__proto__').spawnId,'TR-AIR-ANK');
assert.equal(arenaChoice('sf','f16','normal','ANK').spawnId,'SF-DUEL');
assert.equal(arenaChoice('ist','b737','easy','IZM').spawnId,'IST-DUEL');
console.log('PASS light-tag arenas and deep links preserve regional locations and city selections');
