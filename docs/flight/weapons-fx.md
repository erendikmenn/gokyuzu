# Flame, smoke, bursts and their sound

Pieces of picture and sound in `src/weapons/fx/`, seen and heard on `dev/weapons-fx.html`, and with
the [targets](targets.md) on `dev/targets.html`: no flight uses these effects. The page's sounds as
files: `node tools/audio/weapons-fx-wav.mjs`, with `node tools/serve.mjs` running. Test: `tests/weapons-fx.test.mjs`.

## If they are ever used in a flight

Around places of worship, at least the Great Mosque of Mecca with the Kaaba and the Prophet's Mosque in Medina, a circle of about 3 km
stays free: no burst or similar effect is shown or heard in it. The city data marks these places (`sacred: true`). Before anything here is
used, the flight must ask `src/maps/world/holy-places.js`, as flares and display smoke do.
