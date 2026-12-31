# Online rooms

Up to eight players fly in one room, each in their own aircraft, on San Francisco, Istanbul or Türkiye. The plan behind it, with the stages to come, is `online-savas-plani.md` (Turkish).

## Try it

```
node tools/serve.mjs 5173 --assets-from --online
```

Open `http://<this computer's address in the home network>:5173`, pick an aircraft and a start, press **Online**, open the room and send the invite link from the panel at the top left. The published site has no rooms, so the button does not show there.

## What it does and does not do

- **Unarmed, armed, ghost.** Everyone chooses, and may change it in flight. *Armed* only shows the weapons on the aircraft: **nothing can be fired yet and nobody can be hit**. The window and the panel say so. A *ghost* is on nobody's map and has no distance or "Fly there" in the list; those within 5 km see its name. Whatever finds or hits players later has to ask `isTarget()` (`src/online/protocol.js`).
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

**The others are drawn a little in the past.** The server passes records on 60 times a second. Each page shows a player one record interval plus the line's own unevenness behind the newest record, 60 to 300 ms, and moves between records on a cubic through both places and speeds. Past the newest record the aircraft goes on turning for a second, flies straight for two more, then is hidden until something comes.

**Drawing.** Everybody who flies the same type shares its small model (0.4 to 0.6 MB): one instanced draw per material, however many they are. No light is added to the scene. Other players never ask for a piece of the map; the world streams around the own aircraft only, also after "Fly there".

**Coming back.** A lost line is opened again behind the flight, from 0.3 s to every 5 s, for five minutes. The place in the room is kept for 30 s. A page loaded again gets its place back with a token kept in that tab.

**The server believes the players** about where they are, within the reach of an aircraft (1,200 m/s). That is enough for flying together among friends and not for combat: hits will have to be decided on the server.

## Limits

Eight in a room, 100 rooms, ten new rooms from an address in ten minutes, 40 records and 2 texts a second for a player, texts of at most 1 KB. A connection that goes on over them is closed. A room without players is gone after five minutes.

Only private addresses are let in, and only pages opened at one (`infra/online/server.mjs`). Do not forward the port: this is a development server.
