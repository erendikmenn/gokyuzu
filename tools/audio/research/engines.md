# Engine, rotor and cockpit sounds against recordings

Measured and listened to on 31 December 2026. Nothing of a recording is in the game: the loops are synthesised (`gen_fighters.py`, `gen_airliners.py`,
`gen_a350.py`, `gen_uh60.py`, `gen_common.py`) and set beside the recordings.

## 1. The recordings

US military films from [DVIDS](https://www.dvidshub.net) (public domain) and [Freesound](https://freesound.org).

| Aircraft | Outside, passing | Outside, idling or hovering | Cockpit |
|---|---|---|---|
| F-16 | [276296](https://freesound.org/s/276296/) (CC0) | [DVIDS 870884](https://www.dvidshub.net/video/870884), 1-10 s | [DVIDS 818343](https://www.dvidshub.net/video/818343), 45-54 s |
| F-22 | [DVIDS 887337](https://www.dvidshub.net/video/887337), 9-37 s | [DVIDS 481165](https://www.dvidshub.net/video/481165), 45-54 s | [DVIDS 992946](https://www.dvidshub.net/video/992946), 49-58 s |
| F-35 | [431473](https://freesound.org/s/431473/) (CC BY 3.0) | [DVIDS 959855](https://www.dvidshub.net/video/959855), 271-280 s: in flight, filmed from another aircraft | none |
| NF-5 | F-5: [183627](https://freesound.org/s/183627/) (CC BY 3.0) | T-38: [DVIDS 997699](https://www.dvidshub.net/video/997699), 77-85 s | none |
| KAAN | none; two F-15: [221668](https://freesound.org/s/221668/) (CC BY 4.0) | none | none |
| F-4 | [DVIDS 502800](https://www.dvidshub.net/video/502800), 5-14 s, with music over it: a weak reference | none | none |
| UH-60 | [DVIDS 863502](https://www.dvidshub.net/video/863502), 2-16 s | [DVIDS 641245](https://www.dvidshub.net/video/641245), 11-20 s; [DVIDS 843895](https://www.dvidshub.net/video/843895), 12-20 s | none |
| 737 | MAX: [763040](https://freesound.org/s/763040/) (CC BY-NC 4.0) | none | cabin of a P-8A, at a window: [DVIDS 910648](https://www.dvidshub.net/video/910648), 5-10 s |
| A320 | an unnamed airliner: [868157](https://freesound.org/s/868157/) (CC BY 4.0) | none | none that may be used freely |
| A350 | none | none | passenger cabin: [787790](https://freesound.org/s/787790/) (CC0) |

One film that was used at first is no reference: the F-35's cockpit in [DVIDS 782272](https://www.dvidshub.net/video/782272) (150-155 s) is the end of its music. The
F-35's cockpit loop now has the F-22's lines on the F135's slower fan shaft, an estimate.

A film was left out when its rotor turned at the wrong rate for its caption (a UH-60 beats 17.2 times a second).

## 2. What the recordings do

- **Engines hold their level.** Slices of 0.1 s of 60-250 Hz vary by 0.9-1.2 dB and of 250-1000 Hz by 0.6-0.8 dB, hardly more than plain Gaussian
  noise. The old loops swelled by two to three times that and were heard as breathing.
- **Passing jets are uneven**, but slowly: 1.3-1.7 dB between 1 and 4 Hz above 300 Hz. Hence `torn()`: gusts of 0.6-7 Hz.
- **No narrow resonance.** Three bands of 5 % width in the roar sang like a vowel when they swept down with the Doppler shift; that howl gave every jet
  away. They are 16 % wide now (`growl()`).
- **Cockpits carry lines, not wind.** The P-8A stands on the orders of its 79 Hz fan shaft, the F-16 on 111, 211, 401 and 1787 Hz. Hence the `cabin`
  loops, whose orders keep one phase (`order_set()`).
- **The rotor strikes.** Beside a hovering UH-60 300-4000 Hz pulse as deeply as the lows, and one strike is not as strong as the next. The hiss of the tail rotor
  swells with each of its four blades, 79 times a second (it did so with every other one, 39.5). At full torque the strikes outside peak up to 3.5 dB higher than
  the old ones and go into the limiter for about 0.5 % of the time 30 m beside it, as an F-16's burner does; the loudness is the old one within 1 dB, so the level stayed.
- **The high notes go first with distance**, and a jet that comes closer is louder than one that goes: what is heard is the
  angle of the place the sound left. `em.cos` in `src/audio/index.js` is the angle of now, and the delay line behind those gains brings it with the sound.

## 3. Blind listening

One listener, a model that takes audio as input, heard the recording and then the sound before and the sound after in random order, not told which was
which. Likeness and realism out of 10. The same pair differs by about a point between rounds, so half points mean nothing.

| | before | after | nearer |
|---|---|---|---|
| F-16 passing / idling / cockpit | 6.3 / 4 / 2 | 7.8 / 9 / 8.3 | after |
| F-22 passing / idling / cockpit | 7 / 4 / 1.3 | 6.8 / 8 / 9 | after; passing: before with full power, after with the burner |
| F-35 passing / in flight | 6.3 / 3 | 7 / 8 | after; passing: before with full power, after with the burner |
| NF-5 passing / idling | 5.5 / 5.5 | 8.5 / 8.5 | after |
| KAAN passing | 6.3 | 7.8 | after |
| F-4 passing | 5.5 | 6.8 | after (weak reference) |
| UH-60 passing / hovering / second film of a hover, against the cockpit | 7.3 / 5 / 5 | 8.3 / 8 / 8.8 | after |
| 737 passing / cockpit against the P-8A's cabin | 7.5 / 3 | 6.5 / 6.8 | passing: before; cockpit: after |
| A320 passing / cockpit | 8.3 / 2.5 | 6.5 / 7.3 | passing: before; cockpit: after |
| A350 cabin | 2.8 | 6.8 | after |

Likeness, the mean of the last two rounds: one with full power, one with the burner (the airliners': half power).

**The fly-by of the airliners.** The old fan and jet loops are nearer to the recordings when they pass (metallic, uneven), but beside an engine at steady
full power they surge: 3-5 of 10 there, and the new ones 8. One loop serves both, so the new ones stay. The F-22's and F-35's old loops did the same (3, the
new ones 7-8), and with the burner the new ones pass better too.

**No loop that is recognised.** Engines at steady full power gave themselves away by the same swell every six seconds. A calmer loop was not recognised, but it
passed too smoothly. So the roar and the burner play their file twice, one 13 % slower than the other, and the gusts that never repeat are made while it plays
(`GUST` in `profiles/fighter.js`, `em.gust` in `index.js`). "Clear" repetition became none or faint, with and without the
burner, naturalness 5 to 7-9.

Asked in pairs which one is synthetic, the listener still names the game's sound nearly every time (not for the F-22 and the F-35 idling and the F-22's
cockpit), and likeness is then lower, 4-8. What it misses most: every strike of the rotor alike, a coarser rasp in the 737's cockpit, and jets
that pass too evenly.

The same listener then heard some 30 events (gear, brakes, landing, power up, a failed engine) before and after, without a recording to go by: after was kept in
25. The brake panels hissed like compressed air before; now the air rumbles round them as long as they are out. Most cockpits stay within some 3 dB (A-weighted) of
the loudness they had; full power is 3-5 dB louder on the take-off run, which used to be hardly louder than idle. In an airliner engine and wind give
way by 4 dB while a voice or a horn sounds, as they do in the fighters for a voice. Not compared at all: the A350 from outside, for want of a recording.

## 4. Warnings, words and weather

The same listener, the same way. Next to a recording:

| | |
|---|---|
| 737 ground proximity words, P-8A film | 50 … 10: the new takes 7.5, the old ones 6. "Five hundred, approaching minimums": it took the old ones for the recording. Heard again, three times: twice it would ship the new ones, once the old; within a whole landing's calls the old "five hundred" sticks out (6-8 of 10: hurried, thin), the new one does not (2 at most). So the new ones stay |
| A320 callouts, two A319 cockpit films on Commons | 7-8; "hundred above, minimum" were taken for the recording. Unchanged |
| A320 autopilot disconnect, the same film; 737 configuration horn, P-8A film | 8 and 8.5. Unchanged |
| Near thunder, [616992](https://freesound.org/s/616992/), [567945](https://freesound.org/s/567945/), [717907](https://freesound.org/s/717907/) (all CC0) | 4-5.5 before, 7-9 after (closer, brighter, single echoes); once the new one was taken for the recording |

Without a recording, judged from memory only, so these say what sounds right and not what is proven: the 737's stick shaker (9 of 10, before 4-5), clacker
(7.5, before 5.5) and fire bell (8, before 6; that take struck 20 times a second, the one in the game 15), the F-4's pedal shaker (7, before 5) and snow on the canopy (6, before 4) were redrawn. What can be measured is FlightGear's 737-800YV (GPL-2.0, of
unstated origin; its bell, clacker and shaker were only measured, the autopilot-disconnect wailer is the one sound taken from it): the bell strikes about 15 times a second (the game: 15), the clacker 8.2 (8.5), the shaker about 19. The game's
shaker turns 26 times a second, as the one of a Dash 8 in an NTSB sound study does (25.4-27). The chimes of the Airbuses,
the F-22's and F-35's tones, the F-4's angle-of-attack tones, the altitude alert, the wailer, rain and far thunder were kept (7-9).

The missions' radio lines and the tower: nine lines beside two stretches of the F-16 film "Stroke 3" (combat_tones.md); two of ours were taken for real radio, the
others got 7-8. Unchanged. The tower's sentences got 7-8, their joins 6-8.

## 5. What is still missing

What the listener asked for and the game does not have, checked against the code.

| | Missing | Needs first |
|---|---|---|
| All jets | engine start and shut-down (F-16's jet fuel starter, F-35's power package, the airliners' air start, the UH-60's T700) | a cold start in the flight model: engines run from the first second |
| F-16 | the sound of the emergency power unit | nothing: the flight model has the unit (`fixedwing-failures.js`) |
| UH-60 | a rotor that is engaged and coasts down; a turbine of its own for each engine (both share one loop, so a failed one is only quieter); the stabilator's beeping | the first and the last: states in the flight model. The second: nothing, a second loop |
| 737, A320, A350 | hydraulic and fuel pumps, air conditioning packs one by one | nothing: they would be faint loops in the cockpit |
| 737, A320, A350 | windshear warnings; TCAS | nothing for the first: the weather has microbursts (`weather-field.js`); other traffic that can come close |
| A350 | runway overrun protection: "BRAKE, MAX BRAKING" | a stopping distance the audio can see |
| 737 | the intermittent horn of the cabin altitude | a cabin pressure |
| 737, A320, A350 | "CAUTION TERRAIN", the look-ahead's first step | a caution distance beside the warning's |
| A320, A350 | triple click when the flight director changes its mode by itself | a flight director mode the audio can see |
| Tower | phrases recorded with a rising end, so that a sentence does not sound put together | new recordings |

The radar receiver, the seeker and the PULL UP came with the pull request before this one. The guns belong to the work on weapons.

**"Horns and chimes" switched off** left the F-35 nothing for its warning and caution lights, and the F-22 and KAAN nothing for fire, hydraulics and low fuel: they
have tones where the F-16 speaks. These now follow the setting of the voices in that case: all of them with all voices, no advisories (caution, low fuel) with
the critical ones, none with voices off.

**Open.** The 401 Hz line of the F-16's cockpit may be its 400 Hz electrical supply, which would not follow the engine as the game's does; one recording at one power
cannot tell. A browser that cannot play AAC gets the pack's WAV files; the pack has no `cabin` loop, so there the jets' cockpits are nearly silent.

## 6. Where the loops live

`src/audio/loops/` in git, in place of the asset pack's files of the same name (`loops_in_code.py`), which
play when one of these cannot be had. The nine cabins, which the pack does not have, are there as MP3 too, for a browser that cannot play AAC
(without them its cockpits were up to 9 dB too quiet).
