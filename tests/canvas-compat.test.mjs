import assert from 'node:assert/strict';
import { installRoundRect } from '../src/core/canvas-compat.js';

const calls = [];
class Ctx { moveTo(...a) { calls.push(['m', ...a]); } arcTo(...a) { calls.push(['a', ...a]); } closePath() { calls.push(['z']); } }
installRoundRect(Ctx.prototype);
new Ctx().roundRect(10, 20, 100, 8, 6);
assert.deepEqual(calls[0], ['m', 14, 20], 'radius limited to half the height');
assert.equal(calls.filter((c) => c[0] === 'a').length, 4);
assert.equal(calls.at(-1)[0], 'z');
const own = () => {};
const P = { roundRect: own };
installRoundRect(P);
assert.equal(P.roundRect, own, 'the native method is kept');
installRoundRect(undefined);
console.log('PASS roundRect fallback for older browsers');
