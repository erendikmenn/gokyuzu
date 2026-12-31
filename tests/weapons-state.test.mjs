// The records of live fire (src/weapons/state.js): pools, the event ring, who may know what.
import { createState, missileFor, lockSeenBy, WARNINGS } from '../src/weapons/state.js';

let fail = 0;
const check = (name, ok, note = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };

const S = createState({ missiles: 2, events: 4 });
const a = S.missiles.take(), b = S.missiles.take();
check('a pool gives what it has and then null', a && b && a !== b && S.missiles.take() === null && S.missiles.count === 2);
a.live = false;
check('a freed record is used again', S.missiles.take() === a);

const seen = [];
S.t = 3; S.tell('launch', { by: 'player', x: 5 });
let at = S.since(0, (e) => seen.push(e.type));
check('an event is read once', seen.join() === 'launch' && S.since(at, () => seen.push('again')) === at && seen.length === 1);
for (let i = 0; i < 6; i++) S.tell('hit', { size: i });
const late = []; at = S.since(at, (e) => late.push(e.size));
check('whoever comes late gets the newest, in order', late.join() === '2,3,4,5', late.join());
check('an event carries its time and nothing of the one before', S.tell('x', {}).x === 0 && S.tell('x', {}).t === 3);

const w = S.warn('player', 'track', 'bot-1', 'air', 40); S.t = 5;
const again = S.warn('player', 'track', 'bot-1', 'air', 55);
check('a warning that goes on keeps its start', again === w && w.since === 3 && w.bearing === 55 && S.warnings.count === 1);
check('a missile\'s radar comes before a tracking radar', WARNINGS.indexOf('missile-radar') < WARNINGS.indexOf('track'));
S.calm('player', 'track', 'bot-1');
check('a warning ends', S.warnings.count === 0);

Object.assign(a, { id: 7, by: 'bot-1', target: 'player', guide: 'heat', type: 'aim9x', phase: 'active' });
const mine = missileFor(a, 'player'), his = missileFor(a, 'bot-1');
check('the target of a missile is told neither its target nor its kind', mine.target === '' && mine.guide === '' && mine.type === '' && mine.by === '' && mine.phase === 'guided');
check('its shooter is', his.target === 'player' && his.guide === 'heat' && his.phase === 'active');
check('a heat seeker\'s lock is the shooter\'s secret', !lockSeenBy({ by: 'bot-1', target: 'player', sensor: 'heat', phase: 'lock' }, 'player') && lockSeenBy({ by: 'bot-1', target: 'player', sensor: 'heat', phase: 'lock' }, 'bot-1'));
{
  const T = createState();
  T.warn('p', 'track', 'sam', 'ground', 90, '', 'sam-track');
  T.calm('p', 'track', 'sam');
  check('a warning says what sends, and a used record does not keep it', T.warnings.all[0].emitter === 'sam-track' && T.warn('p', 'search', 'b', 'air', 10).emitter === '');
}
check('a tracking radar is heard, a searching one is no lock', lockSeenBy({ by: 'b', target: 'p', sensor: 'radar', phase: 'track' }, 'p') && !lockSeenBy({ by: 'b', target: 'p', sensor: 'radar', phase: 'search' }, 'p'));
S.clear();
check('clear() empties the lists and keeps the readers\' place', S.missiles.count === 0 && S.t === 0 && S.since(S.seq, () => { fail++; }) === S.seq);

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
