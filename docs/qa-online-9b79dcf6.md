# Online flight and World routes on 9b79dcf6

2 January 2027 · [CI on main](https://github.com/erendikmenn/gokyuzu/actions/runs/53281977080) · #106, #107, #108, #109

## What was checked

The deployed staging page opened the online dialog. In desktop Chromium and a touch viewport, selecting Istanbul and New York on the chart set LTFM and KJFK. Both [Istanbul](screenshots/world-staging-istanbul.webp) and [Sydney](screenshots/world-staging-sidney.webp) loaded their World textures. The signup and code-limit checks used simulated identity responses on the deployed page. Real inbox delivery remains untested.

For the device runs, two local copies of the same client bundle connected to the deployed room service with temporary test members. The static mirrors returned HTTP 404 for the separate leaderboard API. These tests do not measure CDN latency. Both devices used high quality at 1920 × 1080.

| Device | Solo FPS | Eight pilots FPS | Seven server bots FPS | Reconnected after line cut |
| --- | --- | --- | --- | --- |
| Windows, RTX 3060 Laptop | 160.4 / 160.8 | 108.0 / 108.8 | 128.9 | 391 ms |
| Mac mini, M4 | 60 / 60 | 60 / 60 | 60 | 352 ms |

Each FPS sample lasted 24 seconds. The eight-pilot runs used one browser with seven simulated peers. Their median missing record percentages were 0 on Windows and 4.3 / 4.4 on the M4. Both clients refused a ninth pilot. The two-browser checks covered invitations, wrong passwords, mutual visibility, targeting, reconnection, reloading, removal, refused re-entry and [team assignment](screenshots/online-teams.webp).

Both the F-35A on Windows and KAAN on the M4 fired two missiles. A flare diverted the first. The second left 40 health. Four gun hits took the target to 28, 16, 4, then 0. Each run recorded one point and a successful return. See [missile](screenshots/online-missile.webp) and [touch controls](screenshots/online-touch.webp).

The M4 host used the [chart](screenshots/world-rota.webp) and reversed the route in the [room dialog](screenshots/world-rota-online.webp). The Windows guest joined by invitation. Both browsers saw each other at [JFK runway 13R](screenshots/world-online-jfk.webp) with LTFM as the destination, 25 navigation points and the default unarmed mode.

During the World check, Windows measured 162.6 FPS over 24 seconds. The M4 host measured 59.9 FPS across its 80-second session, including time after the guest left. The median missing record percentage was zero on both devices.
