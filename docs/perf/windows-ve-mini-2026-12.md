# Windows and Mac mini: where the time goes, and what was changed (December 2026)

Three graphics cards, two computers:

| machine | card | what the game picks by itself |
|---|---|---|
| Windows 11 laptop | Radeon (integrated, Ryzen) | low |
| the same laptop | GeForce RTX 3060 Laptop | high |
| Mac mini | M4 | high |

Browser: Chrome 159, its own empty profile. WebGL runs on Direct3D 11 on Windows and on Metal on the Mac (both through ANGLE).
Baseline: `36a5c727`. Everything here is a publish build (`tools/deploy/build_dist.mjs`), served on the machine that plays it.

## How it was measured

`tools/perf/survey.mjs` flies the aircraft along the same straight line for every version and records two things:

- **play**: frames as a player gets them (vertical sync where it applies). Mean fps, 1 % low, the longest frame and what caused it.
- **burst**: frames driven by hand, one after the other, with a wait for the card at the end. Milliseconds per frame without any limit.
  Two versions that draw different things can only be compared this way.

Each comparison ran twice, the versions taking turns. A gain counts when it is larger than the difference between two runs of one version.
Windows measurements stop while somebody uses the computer and around minute 0 and 30 (a scheduled task of the owner runs then).

## What was found and changed

### 1. Terrain: a question to the card for every tile (all machines)

`6d8177bd`. Every new terrain tile asked the driver for a piece of state. The answer only comes when all queued frames are drawn, so flying
over a city stopped the game again and again. 1 % low over San Francisco: Radeon medium 12 -> 19, RTX ultra 36 -> 57, M4 ultra 17 -> 43 fps.

### 2. Cockpit displays: the canvas went up, down and up again (Windows)

`2fcacef1`. Chrome draws a 2D canvas on the card. Behind Direct3D 11 it cannot hand that picture to WebGL: every upload reads the canvas back,
waits, and sends it up again. One refresh of the F-16's HUD (937 x 1024) took 13 ms on the Radeon and 11 ms on the RTX; drawn by the
processor it takes 2 to 3 ms.

Over the Bosphorus, cockpit view, 1080p, no frame limit, mean / 1 % low fps:

| aircraft | Radeon low | Radeon medium | RTX 3060 high |
|---|---|---|---|
| F-16 | 48 / 18 -> 76 / 36 | 27 / 8 -> 45 / 22 | 82 / 28 -> 145 / 56 |
| F-22 | 50 / 18 -> 71 / 25 | 33 / 13 -> 45 / 19 | 102 / 25 -> 142 / 40 |
| UH-60 | 45 / 16 -> 70 / 26 | 28 / 14 -> 44 / 19 | 103 / 27 -> 141 / 43 |
| KAAN | not measured | 40 / 21 -> 51 / 28 | 155 / 73 -> 161 / 70 |
| F-35 | 78 / 35 -> 86 / 41 | 43 / 22 -> 50 / 25 | not measured |
| A320neo | 70 / 29 -> 92 / 40 | 41 / 18 -> 54 / 25 | 139 / 34 -> 148 / 59 |
| 737 | not measured | 37 / 14 -> 49 / 25 | 133 / 39 -> 133 / 51 |
| F-4 | not measured | 39 / 16 -> 54 / 27 | 114 / 40 -> 152 / 51 |

(before -> after)

On the M4 the card is the fast way (0.6 ms against 4.9), so nothing changes there.

### 3. Start of the game: the texture encoder's shaders (Windows)

`81570663`. The game packs its textures on the card, and the map waits until the shaders that do it are compiled. Direct3D's compiler writes
out every loop whose length it knows: 1.4 to 2.1 s for each of these programs. With the lengths in a uniform it is 0.4 to 0.5 s.
`889b4274` also stops three from reading three logs back per program (0.3 to 0.6 s).

Istanbul, start of the page to the first playable frame. The measured version also drew with the reversed depth buffer, which was only behind a
switch then, so not all of the gain is the encoder's:

| | cold cache | later starts |
|---|---|---|
| Radeon | 8.6 -> 5.7 s | 5.9-7.6 -> 3.7-4.3 s |
| RTX 3060 | 9.1 -> 6.3 s | 6.0-6.9 -> 4.0-4.5 s |

### 4. Start of the game: one read per level (Windows)

`04c9fa2f`. The packed blocks come back from the card in a buffer. A second read into a buffer makes Direct3D wait until the first is done, and
every picture was read level by level: about 1300 waits for the city's atlas alone. A job now draws all its levels into one target and reads
once. The same bits as before on both cards. Twelve pictures of 512²: Radeon 68 -> 34 ms, RTX 41 -> 24 ms; start of the game on the Radeon
4.7-5.2 -> 3.8-5.0 s.

### 5. The canopy from the pilot's seat (low and medium, all machines)

`53cc2140`. The glass covers most of a fighter's cockpit view, often twice, with a material that cost the Radeon 1.6 to 2.7 ms of a 10 to
12.5 ms frame. On low and medium it is now lit at its corners only. Radeon low: F-16 78 -> 88 fps, F-22 77 -> 94, NF-5 94 -> 109, F-4 91 ->
102, F-35 87 -> 92; medium: F-16 47 -> 50, F-22 48 -> 54. The pictures are 1 to 2 of 255 levels apart. High and ultra: unchanged.

### 6. The loading screen (integrated cards)

`29177f8f`. The largest single gain at the start. The ornaments of the loading screen had the browser put the page together again in every
frame of the display, on the card that was packing the textures. They now move twenty times a second, all on one beat. Second start on the
Radeon: 4.1 -> 2.8 s. No difference on the RTX.

How it was found: a Chrome trace of the graphics process (`disabled-by-default-gpu.service`), which spent a quarter of the start in
`DXGISwapChainImageBacking::Present`.

`f5f94d48` puts the rising texts on the same beat: RTX second start 2.8 / 2.5 -> 2.6 / 2.4 s, Radeon 2.7 / 3.4 -> 2.8 / 3.2.
That is within the difference between two runs: kept because the timers are fewer, not as a gain.

### 7. The encoder and the sky before the world asks (Windows)

`d7b16025`. The encoder's programs start with the renderer, behind the menu; the sky table's shader no longer has loops of known length
(145 -> 62 ms on the Radeon, 134 -> 66 to 80 on the RTX). From the click in the menu to a first flight over San Francisco: Radeon 6.45 /
6.26 -> 5.80 / 5.82 s, RTX 5.44 / 5.26 -> 5.27 / 4.94 (on the RTX hardly more than two runs differ). Later starts: no difference.
Only where the browser has KHR_parallel_shader_compile: without it (Firefox) asking for the result would hold the empty page up.

### Direct3D 11: what writing one layer of a texture array costs

Read in ANGLE's source (`TextureD3D.cpp`, `d3d11/Image11.cpp`, `d3d11/TextureStorage11.cpp`, December 2026) and measured:

- WebGL clears new textures. For a format that cannot be drawn into (all compressed ones) ANGLE does that through a staging texture per layer
  and level: 54 to 65 ms for 128 layers of 512² with ten levels.
- The first and the second write into such a layer read its old content back from the card first, and that waits for everything the card has
  been given: ten waits for the ten levels of a terrain tile. From the third write on the staging texture stays and nothing waits.
- A 2D texture, or an array written whole in one call, does not wait.

One tile, card idle: first and second write 3.6 to 4.6 ms on the Radeon (1.5 to 2.1 on the RTX), later ones 1.2 to 1.5 (0.7 to 1.0), its own
2D texture 1.6 to 1.9 (0.9 to 1.3). In a low flight over San Francisco (75 s) a tile held the graphics process for 14 ms on average on the
Radeon, 55 ms in the worst 5 %; 4.8 and 8.9 ms on the RTX. The frames did not show it: on low, 12 212 of 12 232 frames stayed under 16.7 ms
and none passed 50. So the pool of terrain textures stays as it is.

## Tried and not taken

- **A model's pictures packed all at once at the start** instead of one after the other: first start on the RTX 5.62 s one by one, 5.86 s
  together (three runs each); second start and the Radeon: no difference. The packing of the map's tiles then waits behind them.
- **All tiles of the first view asked for at once**, instead of level by level: over a simulated line of 50 Mbit/s and 40 ms the first start
  on the RTX took 7.5 / 7.0 s before and 6.7 / 6.9 s with it, but three more runs with it gave 7.0 / 6.6 / 7.0. Not more than the noise.
- **Compiling the world's programs while its files still arrive**: first start on the RTX 5.8 -> 5.5 s from a local server, 6.9 -> 6.9 over
  the simulated line; Radeon 5.2 -> 5.2 and 6.35 -> 6.2. The work is the same 56 programs and the processor is busy either way.
