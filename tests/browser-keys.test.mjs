// Ctrl with a key on Windows / Linux (src/flight/input.js): reload and page zoom stay the browser's, and the game does nothing with them
// (Ctrl + R began the flight again, Ctrl + 0 was full throttle). The others stay the game's: a player who takes Ctrl for the throttle holds
// it while flying, and must not get a find bar or another tab. On a Mac Ctrl is the throttle and the browser has Cmd.
//   node tests/browser-keys.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const system = process.argv[2];   // each in a process of its own: the modules ask once
if (!system) {
  for (const s of ['Win32', 'Linux x86_64', 'MacIntel']) if (spawnSync(process.execPath, [process.argv[1], s], { stdio: 'inherit' }).status) process.exit(1);
  console.log('PASS Ctrl + R and Ctrl + 0 / + / - are the browser\'s on Windows and Linux, the rest stays in the game');
  process.exit(0);
}
async function game(platform) {
  Object.defineProperty(globalThis, 'navigator', { value: { platform, userAgent: platform, getGamepads: () => [] }, configurable: true });
  const { createInput } = await import('../src/flight/input.js');
  return () => {
    const on = {}, did = [], input = createInput({ addEventListener: (n, f) => { on[n] = f; } });
    input.setAircraft({ category: 'airliner' }); input.setThrottle(0.5);
    for (const a of ['reset', 'pause', 'flapsDown']) input.on(a, () => did.push(a));
    /** Is the key the game's (the browser gets nothing of it)? */
    const press = (code, key, o = {}, type = 'keydown') => { let taken = false; on[type]({ code, key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, isTrusted: true, target: null, preventDefault() { taken = true; }, ...o }); return taken; };
    const fly = (s) => { for (let k = 0; k < s * 60; k++) input.update(1 / 60); return +input.state.throttle.toFixed(3); };
    return { press, fly, did };
  };
}
const RELOAD = [['KeyR', 'r'], ['Digit0', '0'], ['Numpad0', '0'], ['Equal', '+'], ['NumpadAdd', '+'], ['Minus', '-'], ['NumpadSubtract', '-'], ['Equal', '-']];   // (the last one: "-" of the Turkish layout)
const OURS = [['KeyF', 'f'], ['KeyP', 'p'], ['Digit5', '5'], ['KeyW', 'w'], ['KeyS', 's'], ['KeyD', 'd']];

if (system !== 'MacIntel') {
  const start = await game(system);
  for (const [code, key] of RELOAD) {
    const g = start();
    assert.equal(g.press(code, key, { ctrlKey: true }), false, `Ctrl + ${key} is the browser's`);
    assert.equal(g.fly(0.5), 0.5, `Ctrl + ${key} moves no throttle`); assert.deepEqual(g.did, []);
    g.press(code, key, { ctrlKey: true }, 'keyup');
    assert.equal(start().press(code, key), true, `${key} alone is the game's`);
    assert.equal(start().press(code, key, { ctrlKey: true, altKey: true }), true, `AltGr + ${key} too`);
  }
  for (const [code, key] of OURS) assert.equal(start().press(code, key, { ctrlKey: true }), true, `Ctrl + ${key} opens nothing over the flight`);
  { // "-" held, then Ctrl: the key goes on until it is let go
    const g = start(); g.press('Minus', '-'); const a = g.fly(0.3);
    assert.equal(g.press('Minus', '-', { ctrlKey: true, repeat: true }), true); assert.ok(g.fly(0.3) < a);
    g.press('Minus', '-', { ctrlKey: true }, 'keyup'); const b = g.fly(0.1); assert.equal(g.fly(1), b, 'and stops then');
  }
} else {
  const g = (await game(system))();
  assert.equal(g.press('KeyR', 'r', { ctrlKey: true }), true, 'Mac: Ctrl is the throttle'); assert.deepEqual(g.did, ['reset']);
  assert.equal(g.press('KeyR', 'r', { metaKey: true }), false, 'Mac: Cmd + R is the browser\'s');
}
