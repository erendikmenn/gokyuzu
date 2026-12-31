# Online rooms

Up to eight players fly in one room, each in their own aircraft, on San Francisco, Istanbul or Türkiye. The plan behind it, with the stages to come, is `online-savas-plani.md` (Turkish).

## Try it

```
node tools/serve.mjs 5173 --assets-from --online
```

Open `http://<this computer's address in the home network>:5173`, pick an aircraft and a start, press **Online**, open the room and send the invite link from the panel at the top left. The published site has no rooms, so the button does not show there.

## What it does and does not do

- **Unarmed, armed, ghost.** Everyone chooses, and may change it in flight. *Armed* only shows the load, so far on the F-16 alone (its missiles; the other small models have none): **nothing can be fired yet and nobody can be hit**. The window and the panel say so. A *ghost* is on nobody's map and has no distance or "Fly there" in the list; those within 1.2 km see its name, without a distance. Whatever finds or hits players later has to ask `isTarget()` (`src/online/protocol.js`).
- **No chat.** Names go through the leaderboard's filter (`src/net/names.js`), on both sides.
- **Not yet:** the World map (its grid is laid out per flight, so two players' coordinates cannot be compared), collisions between players, the others' engine sound and paint, smoke, flares and the tanker. A pause shows as "paused" to the others; that has to change with combat.

## How it works

| Part | File |
| --- | --- |
| Messages, the 36 byte record | `src/online/protocol.js` |
| Rooms, limits, passing on | `infra/online/room.mjs` |
| Socket, who is let in | `infra/online/server.mjs` |
| Connection, coming back | `src/online/client.js` |
| Smooth path of another player | `src/online/track.js` |
| Drawing them | `src/online/crafts.js` |
| Panel, names, map marks, sending | `src/online/runtime.js` |
| Window before the flight | `src/online/lobby.js` |

**The own aircraft never waits.** It flies on the same local model as alone; 30 times a second its place, speed, attitude and a few settings are handed to the socket. If the line cannot take them they are left out.

**The others are drawn a little in the past.** Records are stamped with the flight's own clock, and start anew where a slow frame or a hidden page made the flight fall behind the time. The server passes records on 60 times a second. Each page shows a player one record interval plus the line's own unevenness behind the newest record, 60 to 300 ms, and moves between records on a cubic through both places and speeds. Past the newest record the aircraft goes on turning for a second, flies straight for two more, then is hidden until something comes.

**Drawing.** Everybody who flies the same type shares its small model (0.4 to 0.6 MB): one instanced draw per material, however many they are. No light is added to the scene. Other players never ask for a piece of the map; the world streams around the own aircraft only, also after "Fly there".

**Coming back.** A lost line is opened again behind the flight, from 0.3 s to every 5 s, 64 times: five minutes where each try fails at once, up to a quarter of an hour where nobody answers. The place in the room is kept for 30 s. A page loaded again gets its place back with a token kept in that tab. Rooms live in the server's memory; when it is started again, the players still flying bring their room back under its old link. A room nobody was in is gone then.

The WebGPU trial page (`gpu.html`) draws the others without flames and lamps.

**The server believes the players** about where they are, within the reach of an aircraft (1,200 m/s). That is enough for flying together among friends and not for combat: hits will have to be decided on the server.

## Limits

Eight in a room, 100 rooms, ten new rooms from an address in ten minutes, 40 records and 2 texts a second for a player, texts of at most 1 KB. A connection that goes on over them is closed. A room without players is gone after five minutes.

Only private addresses are let in, only through a network card of the home and from that card's own network (not a VPN's), and only pages opened at such an address (`infra/online/server.mjs`). A VPN router elsewhere in the home that hides where its visitors come from cannot be told apart. A device in another routed part of the home, or one that comes by a public IPv6 address, is turned away: open the numeric address of the invitation. Do not forward the port: this is a development server.

## Measured

On a Mac mini (M4), everything on the one machine, 31 December 2026.

**A frame**, 1920 × 1080, high quality, over the Bosphorus at 60 frames a second, alone and with seven different aircraft 60 to 200 m ahead (`tools/online/frames.mjs`, three turns of 15 s each): the time between frames was 16.7 ms at p50 and 16.8 ms or less at the worst in both. The page's work per frame went from 2.3 to 2.7 ms at p50 and was not higher at p95 (4.6 alone, 3.5 with them: the alone turns come first and load more of the city); the online part took 0.3 ms at p95. About 120 more draw calls.

**The line** (`tools/online/measure.mjs`, eight players, 20 s each, loss made as TCP shows it, in both directions):

| Delay there and back | Loss | Others shown behind, p50 / p95 | Off the true path, p99 |
| --- | --- | --- | --- |
| 0 ms | 0 % | 67 / 71 ms | 0.01 m |
| 50 ms | 0 % | 120 / 122 ms | 0.01 m |
| 100 ms | 0 % | 177 / 179 ms | 0.01 m |
| 200 ms | 0 % | 295 / 310 ms | 0.01 m |
| 50 ms | 2 % | 308 / 521 ms | 0.01 m |
| 100 ms | 2 % | 354 / 570 ms | 0.01 m |
| 100 ms | 5 % | 400 / 570 ms | 0.01 m |
| 200 ms | 5 % | 495 / 698 ms | 0.01 m |

A player receives 7 to 8 KB/s and sends 1.1 KB/s (target: under 20). The server's step took 0.2 ms at p95 (target: under 4), 2 % of one core for a full room.

With loss the others stay on their path but are shown up to 0.7 s late, over the plan's 200 ms: on a WebSocket every lost piece holds up all that follow it. That is what the plan's second stage (WebTransport) is for. On a home network it does not matter.
