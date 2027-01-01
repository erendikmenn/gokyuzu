import assert from 'node:assert/strict';
import { setupPage, SmallNode } from './small-dom.mjs';

setupPage({ store:{} });
SmallNode.prototype.showModal = function () { this.open = true; };
SmallNode.prototype.close = function (value) {
  this.returnValue = value;
  this.dispatchEvent(new Event('close'));
};

const { createFlightConfirmation } = await import('../src/ui/flight-confirm.js');
const { createInput } = await import('../src/flight/input.js');
const { shared } = await import('../src/ui/shared.js');
const ask = createFlightConfirmation(window);
const input = createInput(window);
const state = { readyAt:1, paused:false };
const pauses = [], audio = { setPaused: (paused, source) => pauses.push([paused, source]) };
const key = (code, repeat = false) => {
  for (const type of ['keydown', 'keyup']) window.dispatchEvent({type, code, repeat});
};
let pending, count = 0;
input.on('reset', source => {
  assert.equal(source, 'keyboard');
  count++;
  pending = ask('reset',state,audio);
});
input.on('menu', () => { count++; pending = ask('menu',state,audio); });
const box = () => document.querySelector('dialog');
let holds = 0;
input.on('speedbrakeHold', () => holds++);
const throttle = input.state.throttle;
for (const code of ['KeyX','KeyK']) window.dispatchEvent({type:'keydown',code});
key('KeyR');
for (let i = 0; i < 10; i++) input.update(.1, state.paused && !!shared.modalOpen);
for (const code of ['KeyX','KeyK']) window.dispatchEvent({type:'keyup',code});
assert.equal(input.state.throttle, throttle);
assert.equal(holds,0);
assert.match(box().textContent,/yeniden başlatılsın/);
assert.ok(state.paused && shared.modalOpen);
assert.equal(document.activeElement,box().querySelector('button'));
assert.equal(await ask('menu',state,audio),false);
key('KeyR');
key('Tab',true);
assert.equal(count,1);
assert.equal(document.activeElement,box().querySelector('button'));
key('Escape');
assert.equal(await pending,false);
assert.equal(box(),null);
assert.ok(!state.paused && !shared.modalOpen);
assert.deepEqual(pauses,[[true,'confirm'],[false,'confirm']]);

state.paused = true;
key('Tab');
assert.match(box().textContent,/Ana menüye/);
box().querySelector('button').click();
assert.equal(await pending,false);
assert.ok(state.paused);
for (const code of ['KeyR','Tab']) {
  key(code);
  key('Tab');
  assert.equal(document.activeElement,box().querySelector('.accept'));
  document.activeElement.click();
  assert.equal(await pending,true);
  assert.ok(state.paused && !shared.modalOpen);
}
key('Tab');
assert.equal(state.pauseAfterConfirm,true);
state.pauseAfterConfirm = false; // automatic portrait pause ended while the dialog was open
assert.equal(state.paused,true);
key('Escape');
assert.equal(await pending,false);
assert.equal(state.paused,false);
assert.equal(state.pauseAfterConfirm,null);
state.halted = true;
assert.equal(await ask('reset',state,audio),false);
assert.equal(box(),null);
console.log('PASS R and Tab require a choice, keep existing pauses, block repeats and restore sound');

// Pad presses made in the dialog must not take effect when the simulation resumes.
const pad = { index:0, id:'test', connected:true, mapping:'standard', axes:[0,0,0,0],
  buttons:Array.from({length:17}, () => ({pressed:false,value:0})) };
Object.defineProperty(globalThis,'navigator',{value:{getGamepads:() => [pad]},configurable:true});
const controls = createInput(null);
let resets = 0;
controls.on('reset', () => resets++);
controls.setThrottle(.25);
controls.update(.1);
pad.buttons[7] = pad.buttons[8] = {pressed:true,value:1};
for (let i = 0; i < 10; i++) controls.update(.1,true);
assert.equal(controls.state.throttle,.25);
pad.buttons[7] = {pressed:false,value:0};
controls.update(.1);
assert.equal(resets,0);
pad.buttons[8] = {pressed:false,value:0};
controls.update(.1);
pad.buttons[8] = {pressed:true,value:1};
controls.update(.1);
assert.equal(resets,1);
console.log('PASS a gamepad held during confirmation sends no delayed reset or throttle change');
