// The Phantom has its own approach cue instead of the Viper's continuous low-speed tone.
import assert from 'node:assert/strict';
import { flight, listen, tick } from './small-audio.mjs';
import spec from '../src/aircraft/f4/spec.js';

const audio = await listen('f4');
const state = flight(spec, {
  aoa: 16, gearHandleDown: true, gear: 1, ias: 77, airspeed: 77,
  engines: [{ n1: 0.8 }, { n1: 0.8 }], warnings: { lowSpeed: true, stall: true },
});
const step = ticks => { for (let i = 0; i < ticks; ++i) tick(audio, state); };
const starts = () => audio.trace.filter(e => e.kind === 'loop+').map(e => e.id);
step(60);
assert.ok(starts().includes('f4aoa:aoa_stall'));
assert.ok(starts().includes('f4aoa:shaker'));
assert.ok(!starts().includes('vms:lowSpeed'), 'avoid a second continuous tone on top of the Phantom pulses');

state.aoa = 11.7;
state.warnings = { lowSpeed: false, stall: false };
step(10);
assert.ok(starts().includes('f4aoa:aoa_on'));
state.gear = 0;
state.gearHandleDown = false;
state.verticalSpeed = -4;
step(60);
assert.ok(!starts().includes('vms:lgHorn'), 'the F-4 has no sound for forgotten wheels (AD-A145469): the light and the word');
assert.ok(audio.trace.some(e => e.kind === 'voice' && e.id === 'vms:warning'));

const viper = await listen('f16');
const viperState = flight((await import('../src/aircraft/f16/spec.js')).default, {
  aoa: 16, gearHandleDown: true, gear: 1, engines: [{ n1: 0.8 }], warnings: { lowSpeed: true },
});
for (let i = 0; i < 60; ++i) tick(viper, viperState);
assert.ok(viper.trace.some(e => e.kind === 'loop+' && e.id === 'vms:lowSpeed'));
