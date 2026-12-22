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
