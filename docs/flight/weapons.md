# Stores under the wings

In solo free flight, use **Load** on the F-16, F-4E or KAAN to fit missiles or bombs. Choose a standard paint.
Once airborne, press **F7** or tap the weapon name to cycle through available types. Press **Backspace (⌫)** or tap
**FIRE** or **DROP** to release one round. **F6** toggles the cockpit stores page. **R** restarts with the original load.

Missiles fly without guidance and bombs fall under gravity. Impacts have visual and sound effects. There is no lock-on,
damage or scoring. Tanks and empty racks stay attached. Missions, duels and online rooms keep their own rules and
do not have these controls. A clean aircraft has no selectable weapons, including the F-16's decorative wingtip models.

| Part | Where |
|---|---|
| Stores, sizes, weights, sources | `src/weapons/catalog.js`, `blender/weapons/ref.json` |
| Models | `src/weapons/models/stores.glb`, built by `blender/weapons/` |
| Stations, racks, presets, checks | `src/weapons/mounts.js`; every gap: `node tools/visual/stores-fit.mjs --all` |
| Controls and live counts | `src/weapons/flight.js`, `inventory.js` |
| Motion and impacts | `src/weapons/released.js`, [effects](weapons-fx.md) |
| Hung on the aircraft | `src/weapons/hang.js` |
| The load as text, its weight limit | `src/weapons/carry.js` |
| Weight, drag, tanks in flight | `src/weapons/loaded-spec.js` |
| The menu's page | `src/ui/loadout.js` (stored per aircraft; `?stores=mk82` or `?stores=1:aim120c,9:aim120c`) |
| Seen by the others in an online room | `src/online/crafts.js` (`docs/arch/online.md`) |
| The cockpit's page (F6) | `src/avionics/stores-page.js`, `airshow.js` for KAAN |

Saved flights and graphics recovery keep the original load and the number released per station in `stores`
(`src/flight/long-haul-save.js` and `src/core/gpu-resume.js`). For example, `3:mk82:1` means one bomb was released from
station 3. Only restored flights accept this suffix. A save missing a required load would have the wrong mass and fuel.
The `stores` command changes weight and drag in both flight models while preserving current fuel and motion.

Run `node tests/weapons-release.test.mjs` for the inventory and flight models and `node tests/weapons-flight.test.mjs`
for controls, models and impacts.

Drag through the speed of sound is fitted to the F-4E's published top Mach at 36,000 ft (`docs/aircraft/f4-veri.md`, section 4):

| Load | Published | Here |
|---|---|---|
| four AIM-7 | 2.04 | 2.03 |
| and the centre tank | 1.87 | 1.85 |
| and two wing tanks | 1.78 | 1.78 |
| and three tanks | 1.50 | 1.61 |
