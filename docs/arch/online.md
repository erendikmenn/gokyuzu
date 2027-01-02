# Online rooms

Up to eight players fly in one room, each in their own aircraft, on San Francisco, Istanbul or Türkiye. The plan behind it, with the stages to come, is `online-savas-plani.md` (Turkish).

## Try it

```
node tools/serve.mjs 5173 --assets-from --online
```

Open `http://<this computer's address in the home network>:5173`, pick an aircraft and a start, press **Online**, open the room and send the invite link from the panel at the top left. The published site has no rooms, so the button does not show there.

Or with one command, from any branch: the version on GitHub's `main` in a folder of its own, which prints the address to open and is gone again with Enter, Ctrl+C or the window, or after half an hour without anybody and four hours in any case (`tools/online/home.mjs`):

```
d=$(mktemp -d); git fetch origin main && git show origin/main:tools/online/home.mjs > "$d/home.mjs" && node "$d/home.mjs"; rm -rf "$d"
```

A page opened through a private network that runs over the internet (Tailscale, a VPN) loads, but gets no rooms: see "Limits".

### When the link does not open

- Both devices have to be in the same home network. A guest Wi-Fi is another network, and so is mobile data.
- Turn off a VPN on either device.
- The first time, the computer with the server asks whether Node may accept connections. Say yes, or allow it in the firewall's settings.
- Send the link from the panel, not the address bar's `localhost`: that one means the device it is opened on.

## What it does and does not do

- **Unarmed, armed, ghost.** Everyone chooses, and may change it in flight. Only fighters (F-16, F-22, F-35, F-4 and KAAN) in *armed* mode on a combat-capable connection, and fighter bots, take part. The load chosen in the menu controls appearance and weight. Online combat uses its own ammunition rules. Unarmed aircraft, ghosts and team mates are protected. The server sends a ghost’s position only to players within 1.2 km. It has no map symbol, distance, lock or “Fly there”.
- **Firing in flight.** Close the room panel. Hold 1 or the gun button for bursts (1.8 km, 12 damage per hit). Backspace or the missile button launches at an opponent ahead within 6 km (60 damage, one in flight, five seconds between launches). A marked opponent may be up to 45 degrees off the nose. The room checks the selected target again at launch. Space or FLARE can break guidance. At zero health the attacker scores one and the pilot waits at least five seconds before returning.
- **Protocol.** Both ends opt in with `combat: true` on enter/welcome. A two-byte action (4 followed by 1 gun, 2 missile or 3 flare) carries no target or damage. The room checks the last accepted flight records, protection, range, direction and timers. It broadcasts combat events and keeps health and score with each place across reconnections. Positions still come from players. The terrain grid is approximate and only available around the owner.
- **A password** (6 to 24 characters) may be set by whoever opens the room. The server keeps its salted digest only, asks everybody who is not inside already, and makes somebody wait a minute after five wrong ones. After forty in a minute from everybody together each has one try a minute, so who knows it is never kept out by those who guess. Who is inside is not told to those outside.
- **After a restart** the first page that was inside brings the room back. The room's id is a digest of a secret (told only inside), the map, the password and its owner's digest, so nobody can bring it back with another password or owner. Until its owner comes, or for as long as a place is kept, nobody is its owner. Who was sent away stays away: the page of everybody inside keeps a digest for each of the last ten (not across a reload), and the first to come back with them takes those players out again. If only the player who was sent away comes back, the room is theirs after that while. Whoever opened a room is never shut out of it. Bots and marks are gone.
- **The room's owner** is whoever opened it, then the lowest place still taken. The one who opened it is its owner again whenever they come back: a member by their number, on every device of theirs and not for somebody else in the same browser; at home, where nobody is a member, by a key the browser keeps. The owner adds bots and sends somebody away; a member who was sent away does not come back into that room. Whom somebody else sent away while the one who opened it was gone may come again when they are back, also when the server was started again in between: the pages keep those apart. At home, where nobody is a member, the link lets them in again.
- **Somebody who has not moved for 20 minutes** is taken out, so that a forgotten tab does not keep a room. A name somebody there already has gets a number.
- **Bots** (`infra/online/bot.mjs`) take places like players, but make way for a person when the room is full. Each has a character of its own (how bold, how hard it turns, how high it likes to be) and looks round three times a second: it goes after an opponent for roughly 8 to 31 s, gets away from whoever is behind it (a hard turn, turning to and fro, a climb, a dive), helps a team mate who has somebody behind them, flies beside one, hurries after the people when they fly away from it, or goes from place to place, with a roll now and then. Never more than two go after one player, never anybody who is a ghost, paused or on the ground. Whom it goes after is its mark, and the player it is after is told. Fighter bots fire short bursts in pursuit, for five damage per hit.
- **The bots' ground.** The server has no map of its own. The page of the room's owner measures it beside the flight (`src/online/ground.js`: the highest place of each square kilometre, 15 km each way, half a millisecond a frame) and sends it in one message, again after 5 km, and for the same place after 5, 15 and then every 60 s if finer ground has come meanwhile. If the owner is a ghost, it is measured round another player who can be found (300 m higher where that is more than 5 km off: only coarse ground is loaded there), and not at all while nobody can be, so that the bots do not give the ghost away. A bot flies at least 450 m above the highest ground (a building further off may not be loaded yet) and never so steeply that it could not get up in time, and stays within that square. Until the ground is there it goes round a circle the page has looked along. When the owner is somewhere far away, the bots start anew near them; one added there goes round its circle until that ground has come.
- **Two teams, blue and red.** Chosen when the room is opened, or made and ended by the owner in flight. Whoever comes goes to the side with fewer people, may change it, and the owner may move anybody and adds bots to either side. Names, the list and the map show the colours, never the colour alone: names and the small button have the team's letter (M, K; in English B, R), the list says it in words, and the other team's marks on the map are hollow. Whoever comes is told their own team a few seconds later. Ending the teams takes a second press and is told to everybody; made again, everybody is where they were. Bots go after the other team only; without teams everybody is their opponent. A room brought back after a restart has its teams again, and everybody is in theirs.
- **The panel at the top left** closes with its × to a small button (how many are in the room; red when a player has locked on to you; with teams your own team's letter) and stays closed in the next flight until that is pressed.
- **Runway returns.** The owner sends one strip from the map at the start of a flight. After a loss, the room queues pilots and bots in order. Only one aircraft may roll at a time. Fresh ground reports on the strip block the next return. The first airborne record starts ten seconds of invisibility with weapons disabled. A missing connection releases its reservation. Rooms without strip support retain the earlier return path.
- **Flight controls.** No pause, mission list or assisted flight in rooms. Tab or the touch menu opens the exit prompt while the flight continues. Single-player settings are unchanged.
- **Locking on.** Click a contact or press Enter over it. The sight and map point at the selected contact. When a pilot marks a target, everybody sees over the aircraft and in the list who has marked it, and the one it is on is told. It cannot bypass the firing rules. A ghost cannot be marked, and turning into one ends it.
- **No chat.** Names go through the leaderboard's filter (`src/net/names.js`), on both sides.
- **Room location.** Pick a map and start in the room window. On World, pick a departure and optional arrival on the chart in the menu or room window. All pilots share the same pair through the invitation, room information and restart. The room uses a fixed origin for free flight and the same great-circle projection for planned routes. The server accepts World records and bot terrain up to 21,000 km from the origin.
- **Not yet:** collisions between players, other pilots’ engine sounds and paint, smoke and the tanker.

## How it works

| Part | File |
| --- | --- |
| Messages, the 37 byte record | `src/online/protocol.js` |
| Rooms, limits, passing on | `infra/online/room.mjs` |
| Bots, and the ground they get | `infra/online/bot.mjs`, `src/online/ground.js` |
| Socket, who is let in | `infra/online/server.mjs` |
| What is measured, written down | `infra/online/metrics.mjs`, `src/online/report.js`, `tools/online/report.mjs` |
| Connection, coming back | `src/online/client.js` |
| Smooth path of another player | `src/online/track.js` |
| Drawing them | `src/online/crafts.js` |
| Panel, names, map marks, sending | `src/online/runtime.js` |
| Window before the flight | `src/online/lobby.js` |

**The own aircraft never waits.** It flies on the same local model as alone; 60 times a second its place, speed, attitude and a few settings are handed to the socket. If the line cannot take them they are left out.

**The others are drawn where they are now.** Records are stamped with the flight's own clock, and start anew where a slow frame or a hidden page made the flight fall behind the time. The server passes records on 120 times a second and tells everybody, every two seconds, how long each player's line takes there and back (its own WebSocket pings, the quickest of the last eight). Half of both lines is how long a record was under way, so the page knows what the sender's clock says now and draws the aircraft there: on from its newest record by speed and turn. On a line where that would be more than 150 ms past what nearly all records can tell it stays so much behind. Until the times are known a player is shown one record interval plus the line's own unevenness behind the newest record, 25 to 300 ms, on a cubic through both places and speeds. What a new record changes fades in over a tenth of a second. Past the newest record the aircraft goes on turning for a second, flies straight for two more, then is hidden until something comes.

**Drawing.** Everybody who flies the same type shares its small model (0.2 to 1.5 MB): one instanced draw per material, however many they are, and none for a type that is a speck. Somebody moving within 3 km keeps the picture at its full rate and the shadows going while the own aircraft stands. No light is added to the scene. Other players never ask for a piece of the map; the world streams around the own aircraft only, also after "Fly there". A new type is read and linked beside the flight, both sides of its canopy included, and then drawn for the first time one mesh a frame, too small to be seen, before it shows (behind the loading screen all in one): what the first draw still costs does not fall into one frame, also not into the one after the big map closes.

**What they carry.** The load travels as text (`src/weapons/carry.js`, at most 200 characters), once after the flight is made and again with every entry, never with the places. The server and every page that draws it keep it only where it fits that aircraft's stations (`sharedLoad`); anything else is nothing. One more instanced draw for each different load, and its file (2.4 MB) when the first player with one is in the room; a phone draws the copies for afar.

**Coming back.** A lost line is opened again behind the flight, from 0.3 s to every 5 s, 64 times: five minutes where each try fails at once, up to a quarter of an hour where nobody answers. The place in the room is kept for 30 s. A page loaded again gets its place back with a token kept in that tab. Rooms live in the server's memory; when it is started again, the players still flying bring their room back under its old link. A room nobody was in is gone then.

The WebGPU trial page (`gpu.html`) draws the others without flames and lamps.

**The server believes the players** about where they are, within the reach of an aircraft (1,200 m/s). The server decides hits from these records. It does not independently simulate each aircraft’s physics.

## Limits

Eight in a room, 100 rooms, ten new rooms from an address in ten minutes, 60 entries at once and then one a second from an address, 80 records and 2 texts a second for a player, texts of at most 1.5 KB. A connection that goes on over them is closed, within two seconds. A room without players is gone after five minutes.

Only private addresses are let in, only through a network card of the home and from that card's own network (not a VPN's: known by its name, or by having no hardware address), never through a proxy or a public tunnel that says so in its headers, and only pages opened at such an address (`infra/online/server.mjs`). A VPN router elsewhere in the home that hides where its visitors come from cannot be told apart. A device in another routed part of the home, or one that comes by a public IPv6 address, is turned away: open the numeric address of the invitation. Do not forward the port: this is a development server.

## Measured

On a Mac mini (M4), everything on the one machine, other work running beside it, 31 December 2026. A graphics card of a real phone or an old laptop has not been measured.

**A frame** over the Bosphorus at 60 frames a second, alone and with seven different aircraft 60 to 200 m ahead (`tools/online/frames.mjs`, three turns of 15 s each, each kind first in turn). "Joining" is the ten seconds in which all seven come at once:

| | Time between frames, p50 / p99 / worst | Page's work, p50 / p95 | Of that online, p95 | Card, p50 / p95 |
| --- | --- | --- | --- | --- |
| High, 1920 × 1080: alone | 16.7 / 16.8 / 16.8 ms | 2.0 / 2.9 ms | 0.3 ms | 6.0 / 7.9 ms |
| joining | 16.7 / 16.8 / 16.8 ms | 2.7 / 3.6 ms | 0.4 ms | 5.7 / 7.9 ms |
| with seven | 16.7 / 16.8 / 16.8 ms | 2.8 / 4.2 ms | 0.4 ms | 6.3 / 9.3 ms |
| Low, 1920 × 1080: alone | 16.7 / 16.8 / 16.8 ms | 2.7 / 4.1 ms | 0.4 ms | 6.5 / 12.7 ms |
| joining | 16.7 / 16.8 / 16.8 ms | 3.1 / 4.7 ms | 0.7 ms | 7.7 / 10.8 ms |
| with seven | 16.7 / 16.8 / 16.8 ms | 3.4 / 5.2 ms | 0.6 ms | 9.1 / 13.9 ms |
| A phone's screen and settings: alone | 16.7 / 16.8 / 16.8 ms | 2.5 / 4.5 ms | 0.5 ms | 7.0 / 11.4 ms |
| joining | 16.7 / 16.8 / 33.3 ms | 4.5 / 8.0 ms | 0.9 ms | 7.3 / 13.2 ms |
| with seven | 16.7 / 16.8 / 16.8 ms | 3.3 / 5.5 ms | 0.6 ms | 6.2 / 11.3 ms |

About 110 to 200 more draw calls. The card's times come from a browser that lowers its clock when there is little to do: compare within a row's kind only. One of several earlier looks, with other programs busy, had a single wait of 0.2 s while seven came in at once at night.

**Seven coming at once on Windows** (Chrome, Direct3D 11, 1920 × 1080, 1 January 2027, three entries each way, ten seconds from the first one): the longest frame was 145 to 158 ms on a GeForce RTX 3060 at high and 121 to 182 ms on the processor's own Radeon at low, and is 30 to 36 ms in four of six and 49 and 55 ms in the others. Joined while the big map was open, they cost 61 and 30 ms when it closed. three's `compileAsync` waits for the last program of a material only; the NF-5's canopy has two, and the frame that first drew it waited for the other (`src/core/shadow-programs.js`).

**The line** (`tools/online/measure.mjs`, 1 January 2027, eight players weaving at up to 11 g, 15 s for each line, one run, loss made as TCP shows it, in both directions). "Behind" is how long ago an aircraft was where it is drawn, "from where it is" the distance to its true place at that moment, "off the path" the distance to the moment meant to be shown:

| Delay there and back | Loss | Behind, p50 / p95 | From where it is, p50 / p99 | Off the path, p99 | Attitude off, p99 |
| --- | --- | --- | --- | --- | --- |
| 0 ms | 0 % | 0 / 1 ms | 0.1 / 0.32 m | 0.066 m | 3.13° |
| 0 ms | 2 % | 65 / 89 ms | 13.97 / 29.03 m | 1.554 m | 13.1° |
| 0 ms | 5 % | 110 / 152 ms | 23.72 / 33.99 m | 2.928 m | 33.27° |
| 50 ms | 0 % | 0 / 1 ms | 0.18 / 0.67 m | 0.603 m | 11.17° |
| 50 ms | 2 % | 124 / 138 ms | 26.5 / 30.77 m | 1.036 m | 17.06° |
| 50 ms | 5 % | 202 / 203 ms | 43.53 / 45.79 m | 1.71 m | 22.51° |
| 100 ms | 0 % | 3 / 3 ms | 0.62 / 2.43 m | 1.853 m | 21.09° |
| 100 ms | 2 % | 185 / 247 ms | 39.72 / 55.59 m | 0.632 m | 13.56° |
| 100 ms | 5 % | 251 / 255 ms | 53.3 / 57.18 m | 1.352 m | 24.7° |
| 200 ms | 0 % | 120 / 121 ms | 25.91 / 28.06 m | 1.643 m | 19.71° |
| 200 ms | 2 % | 304 / 315 ms | 64.62 / 69.96 m | 1.264 m | 19.1° |
| 200 ms | 5 % | 354 / 357 ms | 75.75 / 79.89 m | 1.216 m | 21.06° |

Before (30 records a second, at least 60 ms behind) a line of 10 ms showed the others 82 ms and 17.6 m behind; it is 1 ms and 0.13 m now. That holds on a quiet line that is equally long both ways, as the ones made here are; nobody can measure the two ways of a real line apart, and half of their difference is an error that stays. An uneven line, after the quickest of 8 s of pings (four a second): 20 ms with up to 10 ms more each way 0 / 2 ms and 0.24 / 0.71 m, 30 ms with up to 30 ms more 5 ms *ahead* and 1.06 / 3.35 m. A player receives about 15 KB/s and sends 2.3 KB/s (target: under 20). The server's step took 0.2 to 0.4 ms at p95 and 1.6 ms at the worst (target: p95 under 4), 4 to 6 % of one core of an M4 for a full room. With loss the numbers change from run to run by up to a third.

With loss the others are up to 0.35 s late: on a WebSocket every lost piece holds up all that follow it. That is what WebRTC is for, later.

## Measuring

`node tools/serve.mjs --online --online-log <dir>` writes down what happens, a JSON line each, a file a day (UTC). Nothing is written without it.

| Line | When | Holds |
| --- | --- | --- |
| `open`, `enter`, `mode`, `leave`, `closed`, `refused`, `struck` (put out for what it kept sending) | as it happens | name, member's number (on the internet), aircraft, map, city, provider, browser and system by name; why a line closed and how long it was open |
| `line` | every 10 s for each player | the server's own pings (quickest, p50, p95, worst, jitter), records a second, bytes, bytes owed |
| `report` | every 10 s from each page | its pings, how late the others were drawn (`behind`: an estimate that takes both ways as equal, below 0 when ahead), how far each new record moved the picture (`off`, metres: measured), how far past their records, records that never came (by their count), times somebody froze or went, frames a second, longest frame (`REPORT` in `src/online/protocol.js`: numbers only, within limits) |
| `server` | every 10 s | rooms, connections, processor, memory, step, event loop, traffic |

An address is never written: on the internet's server the city and the provider are looked up as somebody comes in, and only those are kept (at home they stay empty). A page whose line is down keeps its numbers and sends them when it is back, so a break is always in them. In one minute an address gets 20 lines of `refused` and `struck`, 60 of `enter`, 300 of `report` and 120 of everything else its players do (marking, bots, a new mode); whoever comes in beyond the 60 flies as always and is not written down. Nothing more is written on a day whose file has 450 MB: its last line is `full`, the report says when that was, and the server on the internet sends a warning. Ten full rooms all day would be some 310 MB; with more rooms `DAY_MAX` in `infra/online/metrics.mjs` has to grow, and thirty such days have to fit on the disk. A room and a player's place are written as a short hash, so that the file lets nobody in. A file is deleted after 30 days, looked for at the start and every hour while the server runs; a line without names stays in `summary.jsonl`.

`node tools/online/report.mjs <dir> --out <file.html>` makes a page of it (`--text`: a table). It holds names: do not publish it.
