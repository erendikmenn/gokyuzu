# Flame, smoke, bursts and their sound

Solo free flight, `dev/targets.html` and `dev/weapons-fx.html` use the effects in `src/weapons/fx/`. The flight controller connects the
sound to the game's mixer and drives the WebGL particle pools from `src/weapons/released.js`. The experimental node
renderer shows the released models without the WebGL particles. To export the demo sounds, run
`node tools/audio/weapons-fx-wav.mjs` with `node tools/serve.mjs` running. Run `node tests/weapons-fx.test.mjs` to test them.

## Protected areas

The flight checks the active map's `holy` function before release and along each round's path. A round entering a
protected area disappears silently. When the aircraft enters one, all active rounds and effects are cleared.
`src/maps/world/holy-places.js` protects about 3 km around places marked `sacred`, including the Great Mosque of Mecca
and the Prophet's Mosque in Medina.
