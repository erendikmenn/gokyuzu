# Fighter warning sounds: what the real ones are

Tones: `src/audio/combat-tones.js` · listen: `node tools/audio/render_tones.mjs <folder>` · compare: `tools/audio/compare_tones.py`

## 1. Recordings (public domain, sound from the pilot's intercom)

| | Film | File on Wikimedia Commons |
|---|---|---|
| S3 | F-16C "Stroke 3", Baghdad, 19 January 1991 (USAF) | `USAF_F-16_dodging_6_Iraqi_SAM_launches_on_January_19,_1991.webm` |
| GS | F-14A, Gulf of Sidra, 4 January 1989 (US Navy) | `Gulf_of_Sidra_Incident.webm` |

Nothing of them is in the game: the tones are synthesised from the measurements. (The films carry the voices of real pilots.)

### Radar warning receiver (S3)

The receiver has no beep of its own for a radar. It plays the radar's pulses, so every radar has its pitch and its buzz.

| Seconds | What | Measured |
|---|---|---|
| 206.61-208.9, 219.54-223.1 | radar A: three bursts, then steady | burst 0.268 s, period 0.526 s; lines at multiples of 938 Hz: −15, −0.8, −13, 0, −10, −6, −21, −27 dB (938 … 7504 Hz); between them noise, a third of the energy; the pitch trembles by about 0.5 % |
| 254.0-255.3, 255.6-256.6 | radar B: three bursts, then in slices | lines at 1785 × 1 … 4 Hz: −25, 0, −20, −24 dB; in the bursts slices of 19 ms every 39 ms, afterwards 10 ms every 39 ms (25.6 a second) |
| 186.9, 194.7, 281, 321.5, 335.8 | missile guidance: launch | 1040 Hz square wave (3rd −7 … −14 dB, 5th −11 … −18, even ones below −15), 100 ms on, 100 ms off, seven beeps; the radar's sound stops for it and goes on afterwards |

The steady lines at 400, 800, 1200, 2000, 2800, 3600 Hz are the aircraft's 400 Hz supply in the intercom, not a threat.

AD-A145469 (USAF 1984, tables 4-6 and 9) says the same in words: F-4D "3 beeps in 1.5 sec" at 1000-5000 Hz for a new threat, then steady; launch
1000 Hz, "7 beeps in 1.5 sec"; F-16 threat 1600-5000 Hz steady, launch 1000 Hz at 5 Hz; F-15 1950 Hz, for a launch modulated.

### Heat seeker, AIM-9M (GS)

| Seconds | What | Measured |
|---|---|---|
| 128.5-133.7 | on the target | lines exactly 125 Hz apart (reticle), strongest 1375, 1500, 1625 Hz (−3.5, 0, −4.4 dB), a second hump at 2000-2250 Hz (−16); these lines explain 85-97 % of each 64 ms slice; strength steady within 12 % |
| 137.0-138.4 | after the hit, the target gone | the same beat, the tone inside jumps about, noise below 1000 Hz; strength wavers by 25 % |

AD-A145469: F-16 weapon tone 400-2000 Hz, F-4D AIM-9 400-1200 Hz, F-15 "buzzy growl".

## 2. The aircraft's own tones and words

| Aircraft | Sound | When | Source |
|---|---|---|---|
| F-16 | PULLUP ×4 | ground avoidance, while it lasts | T.O. 1F-16, VMS |
| | ALTITUDE ×2 | below the ALOW height, wheels up, once per descent through it | " |
| | WARNING ×2, pause, ×2 | 1.5 s after a red light on the glareshield | " |
| | JAMMER | jammer asks for consent | word: T.O.; meaning: simulator manuals |
| | COUNTER | the dispenser found a threat and asks for consent (SEMI mode) | " |
| | CHAFF FLARE | a dispensing programme starts (feedback on) | " |
| | LOW / OUT | flares or chaff at the pilot's bingo quantity / none left | " |
| | LOCK ×2 | the radar has locked on (Block 50/52 text: "Advises that radar has locked on to target"; other blocks: ground test only) | T.O. text; disputed in flight |
| | CAUTION ×2 | 7 s after a caution light, unless acknowledged | T.O. |
| | BINGO ×2 | fuel at the value the pilot set | " |
| | DATA, IFF | datalink message, ground test | " |
| | 250 Hz steady / 5 Hz | low speed / landing gear; voices silence both | T.O., AD-A145469 |
| F-15 | words | ENGINE FIRE, AMAD FIRE, FTIT, OVER G, FUEL LOW, BINGO FUEL; 900 Hz at 85 % and 92 % of the g limit | AD-A145469 |
| F-4D | words | CANOPY ×2, ALTITUDE ×2; AoA tones | AD-A145469 |
| F-22, F-35, KAAN | not published | the game lets the F-16's receiver and its words stand in | |

Order (T.O.): PULLUP, ALTITUDE, WARNING, JAMMER, COUNTER, CHAFF FLARE, LOW, OUT, LOCK, CAUTION, BINGO, DATA, IFF. No voice with weight on wheels.

## 3. Proposal for the game (for the judges)

1. **Tones are synthesised** from section 1, not cut from the films: on the films voices, breath and hum lie over them, and the pilots' voices must not
   go into the game. One module, no download, the same on every device.
2. **Radar warning**: a new radar, or one that goes from search to track: three bursts of its own sound. While it *tracks*: its sound steadily, quieter.
   A radar that only searches is silent after its bursts (the receiver's normal mode). Several radars: only the most dangerous one sounds.
3. **Launch** (radar-guided only): the 1040 Hz tone once, in place of the radar's sound, which then goes on; again for each new missile.
   A heat seeker's launch gives no sound.
4. **Heat missile selected**: `seeker-search`, crossing over to `seeker-lock` with the lock's quality; louder as the target grows hotter in it.
5. **Lost warnings** (the cause of "sometimes they do not work"): a system marks a message as said when it *asks* for it. The queue drops it
   after 1.5 s behind a longer message, when a more urgent one cuts it, or while its file is still being decoded, and nobody asks again. New
   rule: a message counts as said only when it was *heard to its end*; until then it waits as long as its cause lasts, and goes when the cause goes.
6. **BINGO** in every fighter. Level: what the way home needs plus a reserve is what a pilot sets; the game takes the larger of a fixed floor and 25 % of
   the flight's fuel. With unlimited fuel there is no BINGO. F-22, F-35 and KAAN take the F-16's word (their own are not published).
7. **Order** as in the T.O. (COUNTER, CHAFF FLARE above CAUTION and BINGO; today they are below everything).
8. **COUNTER / CHAFF FLARE are used for the wrong things today**: COUNTER sounds when two flares are left, CHAFF FLARE when none are. The real ones:
   LOW (few left), OUT (none left), CHAFF FLARE (a programme starts), COUNTER (threat found, press the button). New words needed: LOW, OUT, LOCK, JAMMER.
9. **Voices**: a voice of our own of the same character (calm, clear, unhurried; urgent only for PULLUP), generated, never a copy of a real person's;
   then the headset: 300-3400 Hz (measured on S3: the intercom passes up to about 6 kHz), light compression, a little of the aircraft's hum. The rest of
   the words is spoken again by the same voice, so that all of them sound alike.
