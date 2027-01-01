// What the oldest browsers the build is made for (tools/build/bundle.mjs: Chrome and Edge 89) do not have yet. The first import of src/app/main.js and of
// the simulation's worker. In the bundle the shared pieces run before it: what is here may be used inside functions, not while a module loads.
const add = (on, name, value) => { if (!on[name]) Object.defineProperty(on, name, { value, configurable: true, writable: true }); };
add(Object, 'hasOwn', (o, k) => Object.prototype.hasOwnProperty.call(o, k));   // Chrome 93: without it "Dogfight" only said "Tekrar dene"
// Chrome 92: without it no ships and no tanker, and a mission stopped after its last step
for (const type of [Array, String, Object.getPrototypeOf(Int8Array)]) add(type.prototype, 'at', function at(i) { const n = Math.trunc(i) || 0; return this[n < 0 ? this.length + n : n]; });
// Chrome 103: without it every question to the online rooms' server failed, and there was no "Online" in the menu
add(AbortSignal, 'timeout', (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; });
