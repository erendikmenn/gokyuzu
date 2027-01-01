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

### 8. Flat values of a triangle: the first corner (Windows and Mac)

`c3d1367a`. WebGL gives a `flat` value from the last corner of a triangle, Direct3D and Metal take it from the first. The browser makes up for it in
every draw: a geometry shader on Windows, index buffers written anew on Apple devices. `WEBGL_provoking_vertex` says the first corner will do; every
flat value here is the same at all three. Radeon, 1080p, mean fps: low +21 %, medium +33 % (1 % low +28 %). RTX at high: no change beyond the
noise. The pictures are equal. Firefox cannot be told and draws as before.

### 9. Large cockpit displays at half the size while the screen shows them smaller still (Windows)

`294d8b88`. At the cockpit's own view a flight display covers about 110 px of a 1080p screen and was drawn at 1024. It is made at 512 now and gets its
full size once the wheel zooms in or the window grows. Cockpit over Istanbul, Radeon: UH-60 95 % of frames under 26 -> 19 ms, A320neo
20.5 -> 15 ms. RTX, high, 1 % low: UH-60 64 -> 89 fps, A320neo 68 -> 84, F-16 86 -> 88. The displays of the F-35 and the KAAN keep their size.

### 10. A flight that was left stayed in memory (Safari, iPad)

`d2637f1b`. The way back to the menu was a link like any other, and Safari keeps a page it leaves whole for the back button: the world, the
context, everything on the card. The second flight then loaded on top of the first. Playwright's WebKit has that page cache switched off, so its
runs never showed it; `tools/perf/page-change.mjs` drives the system's own WebKit in a window of its own.

Istanbul, tablet profile, low, all processes of the page together:

| | before | after |
|---|---|---|
| menu after a flight | 1284 MB | 538 MB |
| peak of the second flight | 2115 MB | 1319 MB |
| page left through a link, graphics process | 197 MB | 58 MB |

The same in Safari on iPadOS 27 (simulator, iPad A16, the game's own buttons, low): first flight 902 -> 706 MB, menu 858 -> 615, second flight
1363 -> 842. On medium: menu 899 -> 420, second flight 1455 -> 888. (The newer build also has sections 14 and 15.)

In the players' records the second flight of a visit does not lose its picture clearly more often than the first: devices that lost it once lose it
again. This was a waste of memory, not the main cause of the losses.

The game now replaces the page when it leaves a flight itself. A page left any other way gives its context up on phones and tablets, and comes back
into the same flight when the player returns.

### 11. A card that did not answer (Safari)

`bb8a6361`. WebKit ends its graphics process when that has not answered for 15 s (`gpuProcessTimeoutDuration` in `WebProcess.cpp`). A page sees
the same "context lost" as when memory ran out, but the frames before it tell: they stood still for seconds. Such a loss no longer lowers the
quality for good, and the telemetry says how long the page stood still (`ws`).

### 12. Counting stutter: drawn frames, not refreshes

`3e9dc815`. The laptop's display refreshes 165 times a second while the game holds 60 or 30. `tools/perf/stutter.mjs` counted a refresh without a
drawn frame as a frame of its own, so its numbers were better than the flight. It now measures from one drawn frame to the next. Older results in
notes that do not say "drawn" are not comparable with these.

Radeon, medium, Istanbul, 1080p, one flight each, baseline -> the version of 23 December with sections 13 and 14:

| leg | mean fps | 99 % of frames under | frames over 34 ms per minute | over 50 ms |
|---|---|---|---|---|
| start | 37.4 -> 45.5 | 83 -> 53 ms | 407 -> 338 | 84 -> 28 |
| take-off | 53.7 -> 59.9 | 23 -> 24 ms | 2.7 -> 1.3 | 1.3 -> 0 |
| low over the city | 32.1 -> 58.8 | 42 -> 28 ms | 768 -> 10 | 4.8 -> 1.4 |
| changing cameras | 27.2 -> 54.9 | 73 -> 35 ms | 907 -> 40 | 168 -> 7.5 |
| approach | 29.9 -> 60.0 | 38 -> 21 ms | 929 -> 0 | 0 -> 0 |

On low both versions hold 60 in the air (start 45.8 -> 47.2, about 105 -> 70 draw calls). San Francisco, medium, the new version alone: start 42.7, take-off
58.4, over the city 46.5, cameras 50.1, approach 59.7.

### 13. The depth buffer runs backwards, in floating point (Windows, Apple Macs)

`8e911326`. Log depth is written by the shader, so a card has to shade a pixel before it knows that it is hidden. Reversed z in a 32-bit float buffer
is exact enough from 0.3 m to the horizon and leaves the test in front. Frames driven by hand, milliseconds: Radeon low and medium -17 % (fps
+18 %, 1 % low +16 %), RTX high -14 % (fps +4 %, 1 % low +8 %), M4 high -26 % at 1080p and -36 % at 4K, ultra -25 %. The tablet and phone profiles
gain 10 to 39 % as well; they keep log depth until a real device has shown its pictures.

Intel cards on Windows get it too, without a measurement: none was at hand, and none will be. What wins on the Radeon and on a second kind of card is on
for them as well; the `dz` field of the `dev` beacon tells the two depths apart in the players' records, and `?depth=log` brings the old one back.
(The commit says that everything not measured keeps log depth. That holds for phones, tablets, Firefox and Intel Macs, not for these.) The own aircraft
drawn first in the cockpit is for GeForce and Radeon on Windows only.

Flicker is what a depth buffer can get wrong, and no still picture shows it. `tools/perf/flicker.mjs` reads 40 moving frames back: at seven of eight
places as many pixels flicker as before (-6 to +1 %), a city 5 to 9 km away in 371 instead of 297 of a million. With one depth for all samples of a
pixel, as log depth has it, that is 297 again: not a lack of precision, the antialiasing now tests each sample by itself.
The RTX through Direct3D shows the same: -7 to +1 % at seven places, the far city 353 instead of 285. So does the Radeon: -9 to 0 %, the far city 288
instead of 257.

### 14. A model's file is let go once it has been read (all browsers)

`a14a4c51`. The parser, the packed pictures and the file itself stayed with every clone of a model. Raw data the page holds 20 s into a flight over
Istanbul (Chrome, tablet, low, after a collection): F-16 193.5 -> 168.4 MB, A320neo 185.8 -> 161.1.

### 15. Layers of the page (phones, tablets)

`8c989945`. The flight's display is hidden while the game loads; tablets on low and medium fly without the blur behind the panels, as phones do. Layers
in flight 52 -> 11 (WebKit). Peak of page and graphics process at the start: Istanbul 1370 -> 1337 MB, San Francisco 1331 -> 1284 MB.

### 16. Pictures in blocks on phones and tablets too

`c2e362cb`. Desktops have written their big pictures as BC7 on the card since the first of these rounds; phones and tablets have no such format and kept
four bytes a texel: in the first count of a tablet's flight over Istanbul the terrain alone was 171 of 472 MB, on a phone 144 of 259. The same encoder now writes ASTC 4x4
and EAC there, a quarter of the size, tested on the device before it is used. The loss on terrain colour is that of the desktop (43 to 45 dB), on made-up smooth
blocks a little more: a facade's second map 37 dB against 44, two-channel pictures 34.5 against 36.4. Ten pictures from WebKit lie 0.2 to 0.7 of 255 apart.

| | before | after |
|---|---|---|
| allocated on the card, tablet, medium, a minute over San Francisco | 627 MB | 426 MB |
| the same, Istanbul | 498 MB | 333 MB |
| phone, low, San Francisco cockpit / Istanbul | 281 / 226 MB | 179 / 123 MB |
| page and graphics process in flight (WebKit), Istanbul | 1591 MB | 1283 MB |
| the same, San Francisco | 1810 MB | 1579 MB |

Start on a phone's profile (processor 4x slower, three runs each): 3.0 / 2.4 / 2.5 s before, 2.3 / 2.5 / 2.7 s after, no difference. Only the
processor was slowed down: this says nothing about a phone's graphics chip. No real phone or tablet was at hand, so the encoder leaves a mark while a
driver compiles and tests it, the pages after one that lost its picture over it do without, a flight waits four seconds for it at most, and `te` in the `pl`
beacon tells how it went.

### 17. The version of 9 December was slower on integrated cards, this one is not

The players' records said it (minutes under 27 fps on Windows with an integrated card: 19 -> 26 %). Radeon, 1080p, F-16, no frame limit, mean fps:

| | before it (`f40cdb1a`) | 9 December (`79f26cd7`) | now |
|---|---|---|---|
| medium, Istanbul outside | 48 | 26 | 61 |
| medium, Istanbul cockpit | 36 | 21 | 57 |
| medium, San Francisco | 40 | 19 | 53 |
| low, Istanbul outside | 70 | 49 | 101 |
| low, Istanbul cockpit | 50 | 37 | 92 |

It needed fewer draw calls (463 -> 299) and nearly twice the time on the card (17.8 -> 31.7 ms). The live version with single features switched off, medium: with the
terrain drawn tile by tile again (`?terrainbatch=0`) 26 -> 45, 21 -> 32 and 19 -> 33 fps; without the shadow stand-ins 26, 21, no change. The terrain in one
draw had brought `flat` values, which Direct3D 11 serves through an extra stage for every triangle; `c3d1367a` (above) keeps the one draw and
takes the values from the corner Direct3D wants, so that the stage is not needed.
Two rounds, at most 1 fps apart. No Intel card was at hand; most of the players' integrated cards are Intel.

### 18. The full facades arrive in flight in small pieces (Windows, Radeon)

On a slow line the cities start with small facades and take the full ones a few seconds into the flight. Each arrival had three long frames (one traced flight; the table below has others): 90 to
97 ms after one array of 17.5 MB, 75 to 104 ms after two more in one frame, 66 to 69 ms after the country's set (8 layers of three arrays).

`3f24dc1c`, `b756b480`. The pictures go to the card by rows of cells, are encoded and let go; an array is written level by level, each level whole; a
country's set is exchanged one cell a frame. `c8e2ba2b` is an older main, so other changes are in this comparison, too. Paris on a simulated slow line, high, three flights each, `c8e2ba2b` and `f889799b`:

| | before | after |
|---|---|---|
| frames over 50 ms while the facades change, a flight | at least 3 (55 to 103 ms) | 0 |
| frames over 50 ms, all three flights | 25 | 7 |
| longest frame | 105 ms | 72 ms |
| allocated on the card, peak | 760 MB | 608 MB |
| full facades there after | 9.8 to 11.2 s | 10.3 to 12.4 s |

Across a border, Kehl to Strasbourg, high, three flights each, `6cf47d9c` and `a19e4adf`: the exchange of the set was one frame of 72 to 80 ms in every
flight, now none passes 50 (five of 44 to 48 ms in two of the flights, each after one cell). All frames over 50 ms 6 -> 1, peak 597 -> 496 MB.

Paris again with `a19e4adf` was less clean: two frames of 51 ms at the change, and more frames over 33 ms in two of the three flights (16, 153 and 45; the
old version 20 to 26). The flight with 153 had them long after the change, too, with the card at 17.9 instead of about 15 ms. Not explained.

The largest single write is 13.1 MB (level 0 of 50 layers); no frame over 44 ms followed one in the first Paris flights. The seven frames left there come
at the same places in both versions; their causes are not known.

The last step: no two large writes share a drawn frame, and the next one is free of them (a strip of another picture can still be there). This holds for the facades and the sets of the countries. The pictures of airport ground and trees and the full sea depth are written outside these turns, as before. Paris as above, `0d739545` (main) and `98a72d78` taking turns,
three flights each:

| | before | after |
|---|---|---|
| frames over 50 ms, a flight | 9, 10, 6 | 6, 4, 3 |
| of these at the change | 98 to 117 ms long | one of 52 ms in one flight |
| slowest 1 % | 13.5, 16.6, 20.6 fps | 20.9, 21.8, 24.1 fps |
| frames over 33 ms, a flight | 32, 30, 19 | 36, 46, 31 |
| allocated on the card, peak | 760 MB | 608 MB |

Of the fourth row only the third pair can be compared: 31 instead of 19 frames over 33 ms, most of the new ones 33 to 40 ms. Whether they come from this
change is not known. In the first two pairs the game had lowered its own limit to 41 frames per second (`main` in both, the new version in the second and
probably in the first), where a small delay already passes 33 ms. The slow flight with 153 of them did not come again.

Before, the turns counted callbacks of
the browser. A game held at 30 leaves out every other one, and two writes could meet. On an M4 Max, held at 30, each of 15 steps and 8 cells now has its
own frame (14 and 7 frames before); the build takes 3.7 instead of 3.0 s, the exchange 0.9 instead of 0.6 s, at 60 as long as before. The upload alone
peaks at 75 instead of 249 MB there; the blocks are the same.

### Direct3D 11: what writing one layer of a texture array costs

Read in ANGLE's source (`TextureD3D.cpp`, `d3d11/Image11.cpp`, `d3d11/TextureStorage11.cpp`, December 2026) and measured:

- WebGL clears new textures. For a format that cannot be drawn into (all compressed ones) ANGLE does that through a staging texture per layer
  and level: 54 to 65 ms for 128 layers of 512² with ten levels.
- The first and the second write into such a layer read its old content back from the card first, and that waits for everything the card has
  been given: ten waits for the ten levels of a terrain tile. From the third write on the staging texture stays and nothing waits.
- A 2D texture, or an array written whole in one call, does not wait. This holds for a single level, too. The first write of only a part of
  a level (some of its layers) clears all of that level first (read in the source, not measured).

One tile, card idle: first and second write 3.6 to 4.6 ms on the Radeon (1.5 to 2.1 on the RTX), later ones 1.2 to 1.5 (0.7 to 1.0), its own
2D texture 1.6 to 1.9 (0.9 to 1.3). In a low flight over San Francisco (75 s) a tile held the graphics process for 14 ms on average on the
Radeon, 55 ms in the worst 5 %; 4.8 and 8.9 ms on the RTX. The frames did not show it: on low, 12 212 of 12 232 frames stayed under 16.7 ms
and none passed 50. So the pool of terrain textures stays as it is.

## Tried and not taken

- **An aircraft's parts of one material in one draw** (a `BatchedMesh` that asks each part whether it is in the picture): 173 -> 108 draw calls around an A320
  on a phone's profile (processor 6x slower), and no gain: 81 fps with single parts, 78 joined, over four pairs in two places. The batch's own work, its
  matrices and the upload of them take what the draws give back.
- **A model's pictures packed all at once at the start** instead of one after the other: first start on the RTX 5.62 s one by one, 5.86 s
  together (three runs each); second start and the Radeon: no difference. The packing of the map's tiles then waits behind them.
- **All tiles of the first view asked for at once**, instead of level by level: over a simulated line of 50 Mbit/s and 40 ms the first start
  on the RTX took 7.5 / 7.0 s before and 6.7 / 6.9 s with it, but three more runs with it gave 7.0 / 6.6 / 7.0. Not more than the noise.
- **Compiling the world's programs while its files still arrive**: first start on the RTX 5.8 -> 5.5 s from a local server, 6.9 -> 6.9 over
  the simulated line; Radeon 5.2 -> 5.2 and 6.35 -> 6.2. The work is the same 56 programs and the processor is busy either way.
- **Giving the processor's copy of uploaded vertex arrays back**: counted first (tablet profile, Istanbul). Of about 100 MB only 26 were on the card
  and 8 of those are never read again; the rest belongs to far airports and hidden levels of detail that were not drawn yet. Loading those later
  would be worth more than dropping copies.
- **Flat values as the cause of the iPad losses**: the losses do not follow the browser versions that have the slow path. The change stays for its speed.
- **Safari 27.2 as the cause of the iPad losses**: the first count said so, the cross table with device sizes took it back. Losses go with memory:
  large-memory iPads lose the picture far less often than small ones.
