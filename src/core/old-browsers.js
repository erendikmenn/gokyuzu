// What the oldest browsers the build is made for (tools/build/bundle.mjs: Chrome and Edge 89) do not have yet. The first import of src/app/main.js.
if (!Object.hasOwn) Object.defineProperty(Object, 'hasOwn', { value: (o, k) => Object.prototype.hasOwnProperty.call(o, k), configurable: true, writable: true });   // Chrome 93: without it "Dogfight" only said "Tekrar dene"
