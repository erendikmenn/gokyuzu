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
| 206.61-208.9, 219.54-223.1 | radar A: three bursts, then steady | burst 0.264 s, period 0.526 s; lines at multiples of 938 Hz: −22, −1.3, −15.3, 0, −10.6, −5.6, −21.8, −27.2 dB (938 … 7504 Hz); the noise between them, a third of the energy, is a crackle of single pulses, four of five downwards; nothing above 5.6 kHz but the lines. The tremble of the pitch is the film's own recorder: it is not in the game |
| 254.0-255.3, 255.6-256.6 | radar B: three bursts, then in slices | lines at 1785 × 1 … 4 Hz: −25, 0, −20, −24 dB; in the bursts slices of 19 ms every 39 ms, afterwards 10 ms every 39 ms (25.6 a second) |
| 186.9, 194.7, 281, 321.5, 335.8 | missile guidance: launch | 1040 Hz square wave (2nd … 7th: −17.5, −8, −29, −11, −32.5, −34.5 dB, mean of five), 100 ms on, 100 ms off, seven beeps; the radar's sound stops for it and goes on afterwards |

The steady lines at 400, 800, 1200, 2000, 2800, 3600 Hz are the aircraft's 400 Hz supply in the intercom, not a threat.

AD-A145469 (USAF 1984, tables 4-6 and 9) says the same in words: F-4D "3 beeps in 1.5 sec" at 1000-5000 Hz for a new threat, then steady; launch
1000 Hz, "7 beeps in 1.5 sec"; F-16 threat 1600-5000 Hz steady, launch 1000 Hz at 5 Hz; F-15 1950 Hz, for a launch modulated.

### Heat seeker, AIM-9M (GS)

| Seconds | What | Measured |
|---|---|---|
| 128.5-133.7 (without 129.77-131.42: another tone at 980 Hz lies over it) | on the target | lines exactly 125 Hz apart (reticle), strongest 1375, 1500, 1625 Hz (−3.5, 0, −4.4 dB), a second hump at 2000-2250 Hz (−16); these lines explain 85-97 % of each 64 ms slice; strength steady within 12 % |
| 137.0-138.4 | the target breaking up | the same lines, each flaring up and dying by itself (on the target they do so too, by 2-6 dB). **No film has the seeker without any target: `seeker-search` is an estimate from this slice** |

AD-A145469: F-16 weapon tone 400-2000 Hz, F-4D AIM-9 400-1200 Hz, F-15 "buzzy growl".

## 2. The aircraft's own tones and words

| Aircraft | Sound | When | Source |
|---|---|---|---|
| F-16 | PULLUP ×4 | ground avoidance, while it lasts | T.O. 1F-16, VMS |
| | ALTITUDE ×2 | below the ALOW height, wheels up, once per descent through it | " |
| | WARNING ×2, pause, ×2 | 1.5 s after a red light on the glareshield | " |
| | JAMMER | jammer asks for consent | T.O. (HAF F-16C Dash-1) |
| | COUNTER | the dispenser found a threat and asks for consent (SEMI mode) | T.O. |
| | CHAFF FLARE | a dispensing programme starts (feedback on) | " |
| | LOW / OUT | flares or chaff at the pilot's bingo quantity / none left | " |
| | LOCK ×2 | the radar has locked on (Block 50/52 text: "Advises that radar has locked on to target"; other blocks: ground test only) | T.O. text; disputed in flight |
| | CAUTION ×2 | 7 s after a caution light, unless acknowledged | T.O. |
| | BINGO ×2 | fuel at the value the pilot set | " |
| | DATA, IFF | datalink message, ground test | " |
| | 250 Hz steady / 5 Hz | low speed / landing gear; voices silence both | T.O., AD-A145469 |
| F-15 | words | ENGINE FIRE, AMAD FIRE, FTIT, OVER G, FUEL LOW, BINGO FUEL; 900 Hz at 85 % and 92 % of the g limit | AD-A145469 |
| F-4D | words | CANOPY ×2, ALTITUDE ×2; AoA tones | AD-A145469 |
| F-4E | no sound for forgotten wheels; AoA tones | | AD-A145469, p. 55 |
| F-5E | horn for the wheels | lever up, below 9,500 ft and 210 kt, a throttle below about 96 % rpm, whatever the sink rate; no low-speed tone | T.O. 1F-5E-1 |
| F-35 | PULL-UP ×2 · a tone for low speed · a tone for failures | | PULL-UP: AFMAN 11-2F-35AV3 (2022), 3.14.3.1; low speed: AFI 11-2F-35AV3 (2012), 3.13.2; failures: USAF safety centre 2019 |
| F-22, KAAN, F-4E 2020, NF-5 2000 | words not published | other aircraft's words stand in | |

Order (T.O.): PULLUP, ALTITUDE, WARNING, JAMMER, COUNTER, CHAFF FLARE, LOW, OUT, LOCK, CAUTION, BINGO, DATA, IFF. No voice with weight on wheels.

## 3. What the game does, and why

Four independent reviewers (tones, real aircraft, code, mix) agreed on this.

1. **Tones are synthesised** from section 1, not cut from the films: voices, breath and hum lie over them there, and the pilots' voices must not go
   into the game. `rwr-fighter` has no film: the receiver's sound at another pulse rate, an estimate.
   The lines are not steady: on the film their strength varies by 4.3 dB (1.9 kHz) and 3.4 dB (3.8 kHz) between slices of 2 ms, in the game by 3.9 and
   3.4 dB. Heard in blind pairs with the film by a model that can listen (31 December 2026; likeness out of 10, one listener, ± 1 between rounds):
   radar A 8.6-9.0, radar B 8.3, launch 9.0; it still told the film from the game in most pairs. For comparison: film against film 9.4, an invented beep 2.
2. **Radar warning**: a new radar, or one that begins to track: three bursts of its own sound. While it tracks: that sound without a break, 4 dB lower once
   it is known (3 s, then within 4 s; assumed, for the ear's sake). One that only searches: a slice of its sound at each pass of its beam, every 3 s
   (assumed), softer after 10 s; the real tone follows the first threat on the list, tracking or not (AD-A145469, tables 5-6). Several radars: only
   the most dangerous one sounds.
3. **Launch** (radar-guided only): seven beeps once for each missile, in place of the radar's sound. A missile with a radar of its own gives a new radar's
   bursts when that comes on, no launch tone. Ready in `combat-tones.js`; nothing in the game fires yet. This is the F-16, F-4 and NF-5. The F-35 and the
   F-22 see any launch, a heat seeker's too: once something is fired the F-35 has to say it with its direction
   (["Launch, right 2:00 low"](https://sldinfo.com/whitepapers/the-f-35-and-advanced-sensor-fusion/)).
4. **A message is over when it was heard**, not when it was asked for. It used to be lost behind a longer one, when cut by a more urgent one, during a
   pause, or while its file was still coming. Now it waits as long as its cause lasts, and goes when the cause goes (`once()` in `alertlogic.js`).
5. **BINGO** once each time the fuel falls below: what one arrives with + the way to the nearest runway (60 nm at least) × fuel per mile. Not repeated;
   again after refuelling, not after a bounce. Never with unlimited fuel. The 60 nm are assumed. To arrive with: F-4
   [AFI 11-2F/QF-4V3](https://www.simpits.org/fileproc/dload.php?file=F-4.pdf), 3.21.1; F-22 AFMAN 11-2F-22AV3 (2018), 3.19.3
   ([copy](https://pdfcoffee.com/lockheed-martin-f-22a-raptor-manual-pdf-free.html)); F-35 AFMAN 11-2F-35AV3 (2022), 3.17.1.

   | | F-16 | F-4 | F-35 | F-22, KAAN | NF-5 |
   |---|---|---|---|---|---|
   | to arrive with, kg | 544 | 907 | 907 | 1134 (KAAN assumed) | 363 (T-38's) |
   | kg a nautical mile (estimated) | 5.7 | 11.3 | 6.8 | 11.3 | 4.1 |

6. **Dispenser**: CHAFF FLARE once a programme, LOW at two left, OUT with the last one, nothing for an empty press. COUNTER needs a threat and a consent
   the game does not have: not said. JAMMER likewise. LOCK: the F-16 alone, for a lock in a dogfight mode.
7. **Voice**: made from a description, nobody's voice copied; every word by the same one. Median pitch about 200 Hz, falling; PULLUP two semitones
   higher and quicker. Headset 300-5000 Hz (S3: the intercom passes up to about 5.6 kHz), no hiss. A machine that writes down speech understood each word.

   The description given to ElevenLabs Voice Design, in full (model `eleven_multilingual_ttv_v2`, guidance scale 4, seed 77, second preview, "a1"):

   > A woman in her mid thirties, American, low alto voice, recorded in a dry studio for the voice warning unit of a military jet. Firm, clipped,
   > completely level delivery, no smile, no emotion, crisp consonants, falling intonation on every word. Perfect audio quality.

   The F-22's and KAAN's words are ElevenLabs' stock voice "Matilda". ElevenLabs [retires its stock voices](https://elevenlabs.io/docs/capabilities/voices)
   on 31 December 2026: from then on `gen_cockpit_words.py` can build these words only from the raw downloads it keeps in `data/sf/raw/elevenlabs/`
   (not in git), and a new word needs another voice.
8. **Levels** (LUFS while it sounds, before the alerts' volume): voices −19, bursts −25, a radar's steady sound −28 and later −32. A voice takes the tones
   down 6 dB, engine and wind 4 dB, through the pause before it is repeated too; it silences only the horn and the low-speed tone. Measured in the mix
   of a fight at full burner: new radar 21 dB above what the engine covers, steady 18 and 12, BINGO 21, PULLUP 17 (15-25 is usual for warnings).
   The launch tone, once something is fired: 0 dB in the catalogue, the engine 4 dB down, the radar held back by `step(dt, true)`, voices but PULLUP
   wait 1.4 s.

Assumed for the F-35, taken from the F-16: the gear horn and its limits (190 kt, 10,000 ft, 250 ft/min), the pitch and limits of the low-speed tone, and
the words ALTITUDE and BINGO. Published is only that a low-speed tone, a warning tone and PULL-UP exist.

Sources: [HAF F-16C Dash-1](https://info.publicintelligence.net/HAF-F16.pdf), MLU pilot's guides [M1](https://falcon.blu3wolf.com/Docs/MLU_M1.pdf) and
[M3](https://falcon.blu3wolf.com/Docs/MLU_M3.pdf), [AD-A145469](https://archive.org/details/DTIC_ADA145469),
[AFMAN 11-2F-16V3](https://static.e-publishing.af.mil/production/1/af_a3/publication/afman11-2f-16v3/afman11-2f-16v3.pdf),
[AFMAN 11-2F-35AV3](https://static.e-publishing.af.mil/production/1/af_a3/publication/afman11-2f-35av3/afman11-2f-35av3.pdf),
[AFMAN 11-2T-38V3](https://static.e-publishing.af.mil/production/1/af_a3/publication/afman11-2t-38v3/afman11-2t-38v3.pdf),
[AFI 11-2F-35AV3, 2012](https://www.bits.de/NRANEU/others/END-Archive/afi11-2f-35av3%2812%29.pdf), [F-35 warning tone](https://www.safety.af.mil/News/Article-Display/Article/1940959/keeping-cool-over-salt-lake/),
[T.O. 1F-5E-1](https://pdfcoffee.com/northrop-f-5ef-flight-manual-pdf-free.html).
