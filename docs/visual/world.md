# The world from the air: defects and what was done

Twenty fixed places on the three maps, ground to 12 km, morning to night (`tools/visual/places.mjs`, sheets with
`tools/visual/sheet.py`). References: openly licensed photographs taken from aircraft (Wikimedia Commons, list with authors
and licences kept beside the captures, outside git): Bosphorus from the plane, Approaching Istanbul, Descente sur Istanbul,
Adalar, Boğaziçi Köprüsü, Istanbul at night, Marin County and Angel Island, Baie SF, San Francisco Bay Delta.

Clouds are not in this list: the owner asked for a sky without clouds (16 December 2026), `tests/gpu.test.mjs` keeps it so.

## Defects at b90817d (most visible first)
| # | What the picture shows | What a photograph shows | Cause |
|---|---|---|---|
| 1 | a hard line between ground and sky; above 6 km a grey band between the last ground and the horizon | ground, haze and sky run into each other in pale blue | the day grade is on the sky dome only, not on the haze; the far plane cuts the world at 80 km (12 km up: 8.6° below eye level, the real horizon is at 3.5°) |
| 2 | everything dim and grey: means of 70-110 of 255 on sunny pictures | sunlit land in the middle of the range, haze bright | exposure 1.14 under ACES, whose toe darkens and greys the middle |
| 3 | bright turquoise along every shore, hard dark blots further out | Boğaz and bay: one deep blue, a narrow lighter rim at most; turquoise belongs to the Aegean | one shallow colour for all seas, reached over 14 m of depth |
| 4 | sky navy at 500 m, beige-green at the horizon | medium blue above, whitish blue below | grade multiplies the zenith by (0.78, 1.07, 1.45) |
| 5 | sun: a pink-white wash over a quarter of the picture, glitter a smooth white blob | small glare with a warm rim; glitter broken into streaks | glow terms clip per channel; far water has one roughness |
| 6 | close range (150 m - 2 km) painted, soft fields; forests flat | field texture, single trees, canopy with light and shade | 10 m imagery magnified; grain only within 600 m |
| 7 | night: window dots on black, streets hardly there; a brown sky with a hard black edge | the street network in sodium orange is the picture, the sky nearly black | ground gain 0.25; skyglow gradient without haze below it |
| 8 | empty sea | ships and white wakes everywhere on the Boğaz and Marmara | none exist |
| 9 | F-16 cockpit: olive sea, yellow city | colours outside nearly unchanged | gold canopy glass lit from inside (aircraft file, reported to its session) |
| 10 | mountains above 2,000 m bare | snow on Uludağ from autumn to June | summer imagery |
| 11 | WebGPU shows none of the day look | the same picture | `chooseDaylight` leaves the node path out |

## What was done
`?lookfx=0` shows the day before (WebGL; WebGPU had no day look at all then), `?nightfx=-air,-streets` the night before; single parts: `?lookfx=-water`. Each part is a commit of its own.

| Defect | Part | What it does | Low / phones |
|---|---|---|---|
| 1, 2, 4, 5, 11 | `grade` | one colour of air for dome, haze and far ground; exposure of a photograph (1.55); a warmer grade below 16° of sun; WebGPU too | the same (constants) |
| 1 | `far` | the ground reaches the horizon: far plane 80 km up to 1.8 km, then growing to 320 km; the earth's curve in the haze | far plane yes, curve not on phones |
| 3, 5 | `water` | each sea its own colour (Marmara and Black Sea, Aegean and Mediterranean, Lake Van, the Bay; from the camera's place, `sea.js`), a narrow lighter shore, glitter broken by wind patches and fading from about 45 km out (a low sun had a twin on the horizon) | colours, the sky's mirror, wider glitter; no wind patches |
| 6 | `ground` | crowns in woods, patches in fields out to 7 km | off |
| 10 | `snow` | snow on the Türkiye map above a line that follows the country (`snowRise`): 2,130 m on Uludağ, about 2,500 to 2,700 m along the Black Sea, 2,830 m on Erciyes and the Toros, 3,000 to 3,080 m from Palandöken to Ağrı | off on phones |
| 8 | `ships` | ferries, container ships and tankers under way with wakes, at anchor, lamps at night (`src/world-sf/ships.js`) | low: every second one, 40 % of the range; phones: none |
| 7 | `air`, `streets` | see `gece.md`; on the Türkiye map 22 large cities light the air, the three that count most at a time | more light, no points |
| 9 | - | aircraft file, reported to the F-16 session | |

San Francisco's fog bank is drawn in the classic day only (`wantsFogBank`): it is a cloud to the eye, and it hid the Golden Gate from the west.
İstanbul's 2 m ground (`mapexp.js`: roads, parks, paving; high quality near the city and LTFM) is patched into the terrain shader by text. A
shortcut in `FRAG_MAP` that encloses one of its anchors takes it off the ground without a word, as 7275a7d did until 9cd23fd;
`tests/local-ground.test.mjs` now checks what encloses each part.

Ships: routes are least-cost paths over the maps' depth charts, `tests/ships.test.mjs` follows every ship for eleven hours and fails if bow,
middle or stern touches land. They are scenery: no collisions, not in the sim, not shared between players. Five draws at most, about 15,000 triangles.
Fetched after the game is playable, so the start does not wait for them.

## What it costs
`tools/visual/cost.mjs` compares pages at the same still frame, main pass only, and shows its own noise (the old page against itself).
Paid for in the same shaders, without a visible change (means of 0.003 to 0.22 of 255 on still pictures): open water no longer reads the wave and foam textures whose weight is zero
there (4 of 9 past 3.5 km), land skips the water's slope and normal maths, the earth's curve is worked out per vertex, ground past 40 km
stays coarse behind its haze, land no longer looks up the environment map twice.

The sky is drawn after the ground, only where no ground is (WebGL; `GROUND_ORDER` in environment-atmosphere.js).

Main pass against b90817d on an M4 Max, 22 December 2026, other work running (fast quarter of the draws; in brackets the old page
against itself). High, at 02253d6 (480 draws, a quieter hour): İstanbul 500 m -2 % (-2), 2 km +4 % (+1), 12 km -6 % (+3), Türkiye 2 km +2 % (+4),
6 km -11 % (-6); round by round +1, -1, -7, +1 and -9 %. (First numbers for İstanbul, -21, -16 and -10 %, were taken while 7275a7d had lost the
2 m ground: void.) Before that: San Francisco 500 m -6 % (-1), 2 km -12 % (-9), Türkiye 12 km -33 % (+13), where 47 tiles are drawn instead of 92; İstanbul at night 2 km -17 % (-6),
6 km -17 % (-5). Medium Türkiye 2 km -3 % (-14), 12 km -50 % (+15). Low İstanbul 500 m -21 % (-10), 2 km -9 % (-7). Phone: nothing
slower outside the noise, which is large there (draws under 1 ms). The numbers without a
commit were measured before the sky's new order (528ff51). Not measured: a real phone; WebGPU, where the curve and the grade are worked out for
every pixel in fog behind switches, on classic pages too.

Still weak (second review): the far sea stays darker than the land beside it; from 6 km up a city at night is points of one size, without its
bright main roads; a thin bright line on the horizon at 12 km, stronger on phones. The ground between 150 m and 1 km is imagery of 10 m resolution with grain on top; no single trees outside the places the city
files plant them; the night exists on WebGL only.
