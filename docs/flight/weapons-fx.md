# Flame, smoke, bursts and their sound

Pieces of picture and sound in `src/weapons/fx/`, seen and heard on `dev/weapons-fx.html` only: no flight uses them. The page's sounds as
files: `node tools/audio/weapons-fx-wav.mjs`, with `node tools/serve.mjs` running. Test: `tests/weapons-fx.test.mjs`.

## If they are ever used in a flight

Around places of worship, at least the Great Mosque of Mecca with the Kaaba and the Prophet's Mosque in Medina, a circle of about 3 km
stays free: no burst or similar effect is shown or heard in it. The city data must mark these places (`sacred: true`) and the flight must
read that mark before anything here is used.
