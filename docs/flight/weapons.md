# Stores under the wings

What the game has: models of stores and what carries them, the player's choice before a free flight, their weight, drag and fuel
in the flight model, and a stores page in the cockpit. Nothing can be fired or
released, and nothing is guided or aimed.

| Part | Where |
|---|---|
| Stores, sizes, weights, sources | `src/weapons/catalog.js`, `blender/weapons/ref.json` |
| Models | `src/weapons/models/stores.glb`, built by `blender/weapons/` |
| Stations, racks, presets, checks | `src/weapons/mounts.js`; every gap: `node tools/visual/stores-fit.mjs --all` |
| Hung on the aircraft | `src/weapons/hang.js` |
| The load as text, its weight limit | `src/weapons/carry.js` |
| Weight, drag, tanks in flight | `src/weapons/loaded-spec.js` |
| The menu's page | `src/ui/loadout.js` (stored per aircraft; `?stores=mk82` or `?stores=1:aim120c,9:aim120c`) |
| Seen by the others in an online room | `src/online/crafts.js` (`docs/arch/online.md`) |
| The cockpit's page (F6) | `src/avionics/stores-page.js`, `airshow.js` for KAAN |

A saved flight and one that comes back after a graphics failure keep their load (`stores` in `src/flight/long-haul-save.js` and
`src/core/gpu-resume.js`); a save without it is refused for an aircraft that carries something, as mass and fuel would not fit.

Drag through the speed of sound is fitted to the F-4E's published top Mach at 36,000 ft (`docs/aircraft/f4-veri.md`, section 4):

| Load | Published | Here |
|---|---|---|
| four AIM-7 | 2.04 | 2.03 |
| and the centre tank | 1.87 | 1.85 |
| and two wing tanks | 1.78 | 1.78 |
| and three tanks | 1.50 | 1.61 |
