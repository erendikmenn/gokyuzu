# Private online flights

Choose **Çevrimiçi** in the flight menu. **Oda kur** creates a private room. Choose a map, a departure, an aircraft and either **Serbest uçuş** or **Işık düellosu**. On Türkiye, a free-flight host can also choose **Ortak varış**. Every pilot previews the common route and confirms it with **Rotayla uç**. Final approaches already have a destination.

Send the code or the invitation link privately. The recipient can also use **Kodla katıl** and paste the link. Opening the invitation previews the join form. The browser connects only after the recipient confirms. Both players must have access to the same game deployment.

In a free-flight room, **F2** opens the pilot list. Jet pilots can use **F4** or **İKMAL** for a personal GÖK-01 practice run. The tanker follows the caller's route, remains local to that screen and never modifies another pilot's flight. The room has unlimited fuel. The shortcut remains F4 if the pilot leaves the room and keeps flying. A fresh offline flight uses **F2** for the tanker.

- **Serbest uçuş** supports up to eight pilots. Each chooses an aircraft. Everyone shares a map, time of day, departure and optional initial destination. Runway starts are staggered along the centreline. Pilots can take off, land, use the cockpit, edit their own routes and use their normal assist preference. Fuel is unlimited. Peer aircraft are visual, with no contact physics.
- The coloured pilot markers, minimap and **J** map help locate friends. Open the pilot chip or use **F2** to send one of six preset messages, invite someone or choose **Yanına uç**. The last action resets your aircraft near a pilot flying safely above the local terrain. It requires a fresh airborne position. Nobody can move another player.
- **Işık düellosu** is a private two-player light game. Both pilots choose jets. After the countdown, hold **Boşluk** while the other player is in the circle. **Enter** activates a temporary shield. On touch screens, automatic light is enabled initially and the shield has its own button. The server runs the score, timer and rematch. Pausing, opening the map, leaving the tab or losing the connection holds the round for both players.
- **Odadan ayrıl** leaves a shared free flight running locally. Leaving a duel returns to the menu. The host can leave a room without ending other pilots’ flights. A short interruption reserves the same seat for 65 seconds. Automatic reconnect ends after 60 seconds. A reload, relay restart or long outage may require a fresh invitation.

## Local flight

Use Node.js 22.15+ and the repository's game assets. The normal asset pack and any locally built aircraft must be in place. The two tool directories have separate lockfiles. Run these commands from the repository root.

```sh
npm ci
npm ci --prefix infra/multiplayer
node tools/assets/setup.mjs
node tools/assets/online.mjs
node tools/assets/online.mjs --check
node tools/serve.mjs 8000 --online
```

Open `http://127.0.0.1:8000/` in two browsers. For a second device, use the host's LAN address on both devices and allow only the trusted network through the local firewall. Plain HTTP is suitable for a trusted local test. If the browser denies clipboard access, copy the selected text manually. The static-only server has no room endpoint. `--online` enables the local WebSocket adapter on the same port. Ordinary solo flights start no multiplayer timers, asset loads or sockets.

The baker generates `assets/online/*.glb` outside Git. It reuses the actual paint and lightweight geometry. KAAN and F-35 use the full exterior for the near replica, including cockpit trim, transparent canopy and gear. Their distant aircraft use the existing tiny one-draw LODs. The phone switches to the detailed version within 540 m, desktop within 810 m, or sooner when zoomed in. Moving away uses a wider threshold. The renderer shares meshes, has no per-peer simulation, lights or shadow passes, and normally limits detailed phone replicas to the closest three. It keeps detail for all pilots within 200 m.

A partial local bake accepts `--only=kaan,f35`. Before a release run the full bake. The build checks source hashes, at most five draws, 27,000 triangles, 1,050,000 bytes and one embedded KTX2 image up to 1,024 px per replica. It writes the standard `assets/versions.json` directory version. Builds without multiplayer and the public source asset pack skip `assets/online`. Each underlying aircraft and livery retains its existing asset licence.

## Verify

The tests below need the development server running. Install Playwright's Chromium if the repository's browser checks have not already done so. The browser tests use independent desktop and touch contexts in two separate Chromium processes.

```sh
for f in tests/online-*.test.mjs; do node "$f" || exit 1; done
node infra/multiplayer/verify.mjs http://127.0.0.1:8000 http://127.0.0.1:8000
node infra/multiplayer/verify.mjs http://127.0.0.1:8000 http://127.0.0.1:8000 --cigli
node tools/qa/online.mjs http://127.0.0.1:8000/ --regional --shots /tmp/gk-rooms
node tools/qa/online-load.mjs http://127.0.0.1:8000/ --plane a320neo --out /tmp/gk-load
node tools/qa/online-load.mjs http://127.0.0.1:8000/ --plane b737 --phone --out /tmp/gk-load
```

- Omit `--regional` until the regional data and both aircraft are installed. Use `--case ground`, `air`, `tag` or `regional` to isolate a run. The tests exercise real controls, a desktop and touch pairing, joining across different initial menu maps, a live map, pilot messages, a round, rematch, reconnect and departure. The aircraft smoke and route checks depend on the display liveries and Türkiye data. Screenshots may show the invitation while the temporary room exists.
- Add `--case ground --takeoff` for a real-time A320neo and 737 takeoff at LTBA. The test checks climb, retraction of both sets of gear and touch control clearance. Run `--case landing` separately for the longer LTFM final approach. The two airliners start in trail, use their normal cockpit autopilots and must each touch down on the runway with a recorded landing.
- The load check uses loopback only. It holds one cockpit at LTBA, turns off automatic frame pacing for a comparable refresh rate, connects seven synthetic WebSocket peers and then releases them. It reports frame intervals, draw calls, geometry, peer message counts and pixel ratio. The touch profile is an emulation on the machine running Chromium.
- To exercise the Worker locally, run `npm --prefix infra/multiplayer run dev`. Use the URL Wrangler prints as both arguments of `verify.mjs`. This exercises the same handshake as the Node adapter. `npm --prefix infra/multiplayer run check` creates a dry-run bundle.
- Run `node tools/qa/staging-ribbon.mjs http://127.0.0.1:8000/ /tmp/gk-ribbon` against a staging build to check the version label on five touch sizes and one desktop. The room tests also check the label against multiplayer controls.

## Staging service

The static game can stay behind its existing CloudFront access rules. The separate Worker exposes only `GET /mp/health` and WebSocket upgrades to `/mp/v1`. It never proxies the game or forwards site authorization, cookies or headers to a third-party application. One in-memory [Durable Object per room](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) owns the clock and seats. The Worker uses a SQLite-class binding compatible with the free plan and performs no persistent writes.

1. Review `infra/multiplayer/wrangler.jsonc`. Staging pins the exact game origin in `MP_ORIGINS`, enables the Worker endpoint and applies a per-client [upgrade rate limit](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). Use the existing account and environment for any authorized deployment. An isolated staging bundle check is `cd infra/multiplayer && npx wrangler deploy --env staging --dry-run`.
2. Supply the exact HTTPS relay origin through `MP_RELAY_ORIGIN` to both the staging header policy and the staging game build. Only a lowercase HTTPS origin with no credentials, path, port, wildcard, query or fragment is accepted. The enforced and report-only policies add just the WebSocket endpoint to `connect-src`. The game never reads a relay URL from an invite, query or storage. Keep the current CSP mode and HSTS settings when reviewing a policy change.
3. Verify the deployed relay with `node infra/multiplayer/verify.mjs "$MP_RELAY_ORIGIN" https://staging.fs.erenailab.com --regional`. The test creates one ephemeral room, checks that its destination reaches both pilots and closes its sockets. No private room codes are printed.
4. Build the staging client with the same environment variable and run the real two-browser test from an allowed staging network. Both game clients must be using the same current deployment. The following builds a local staging copy without changing the hosted game.

```sh
export MP_RELAY_ORIGIN=https://your-staging-relay.example.com
DEPLOY_TARGET=staging node tools/deploy/build_dist.mjs --out /tmp/gk-staging
node tools/serve.mjs 8000 --root /tmp/gk-staging --online
```

The loopback host always uses the local socket in this preview. An explicitly configured production build ignores the multiplayer setting. A staging build without the setting omits the button and replicas. To turn staging rooms off, republish that build, restore the staging policy without the endpoint and disable new upgrades with `MP_ENABLED=0` in the Worker configuration.

For a single server behind an existing HTTPS reverse proxy, `MP_RELAY_ORIGIN=self` selects same-origin WebSockets. `MP_ORIGINS=https://game.example.com npm start --prefix infra/multiplayer` starts the standalone Node adapter on `127.0.0.1:8787`. Route only `/mp/v1` upgrades to it, preserve `Origin` and the subprotocol, and disable logging of upgrade headers. Set `MP_BIND` and `MP_PORT` only if the hosting layout needs them. A single Node process owns its rooms. Independent replicas cannot exchange seats.

## Network and privacy

- A cryptographically random 50-bit room key is shared in a URL fragment. The key is removed from the address bar on lobby entry and travels to the relay in the negotiated WebSocket subprotocol. A separate UUID-based reconnect ticket stays in the session's private memory. Neither is stored in browser settings, release telemetry, the roster or chat. Keep invitations private. Access to the code grants access to that room. The relay can see the code and client address, so never log the upgrade's headers at a gateway.
- No lobby directory, player accounts, voice, arbitrary chat, public score submission or persistent room history. Callsigns and messages come from fixed in-game lists. Origin checks protect browser use. They do not authenticate an arbitrary client. This is casual multiplayer with client-owned flight dynamics.
- The host chooses an immutable map, local spawn identifier, time and optional named destination. Receivers check their own map registry, including the source city and selected destination. No map coordinates, shaders, asset paths or executable input are accepted as room options. Clients send only a known aircraft ID, preset controls and fixed frames. The relay validates payload lengths, seat assignments, finite values, pose bounds, plausible movement, allowed controls, backpressure and per-socket rates.
- Snapshots are 36 bytes at up to 15 Hz. A stationary or paused free-flight pilot drops to 2 Hz until movement resumes. Seven active incoming peers total about 3.8 kB/s of pose payload before transport overhead. The client uses an eight-snapshot ring, a 100 ms [interpolation delay](https://gafferongames.com/post/snapshot_interpolation/), cubic positions, quaternion interpolation and up to 150 ms of prediction. Older aircraft disappear after two seconds. Local flight controls never wait for an acknowledgement.
- Relays and browsers use a shared protocol version. Build the relay and client from matching commits. A third-party script serving the same page could read the visible invitation. Share a fresh code if an invitation is exposed.

## Capacity

The [Cloudflare Durable Objects pricing page](https://developers.cloudflare.com/durable-objects/platform/pricing/) lists 100,000 compute requests and 13,000 GB-s per day on Workers Free, with a 20-to-1 billing ratio for incoming WebSocket messages and no charge for outgoing messages. These limits are account-wide and can change. The standard WebSocket API keeps an active room resident. A 128 MiB object consumes about 450 GB-s per active hour. A continuously full eight-pilot room at 15 Hz plus four-second application heartbeats consumes roughly 22,000 request units per hour before control messages. That is about four full-room hours per day when no other service uses the budget. Short sessions and smaller rooms use fewer request units. Treat the free relay as a limited staging service, monitor account usage and avoid automatic plan upgrades.
