"""Trial set for the sound plan (docs/audio/ses-plani.md): a few ElevenLabs sound effects and fictional ATC lines.

Writes WAV files to the folder given as the first argument (default: data/sf/raw/trial/, gitignored). Not part of the
asset build: it only lets the team listen before the full set is generated. Radio lines are written twice: dry (what
the game ships; the radio colour is applied live with Web Audio) and `_radio` (an offline preview of that colour:
band-pass, light distortion, hiss, key click and squelch tail, the same chain src/audio/radio.js builds).

All call signs and frequencies are fictional. Voices are ElevenLabs premade voices (no clone of a real person).

  python3 tools/audio/gen_trial.py [out_dir]
"""
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(__file__))
import elevenlabs as el  # noqa: E402

SR = 48000
V3 = 'eleven_text_to_sound_v3'

SFX = [
    # name, prompt, seconds, model, loop
    ('f16_ab_flyby', 'Single-engine fighter jet low and fast flyby with afterburner, overwhelming crackling roar, '
     'strong doppler, recorded from the ground at an airshow, no music, no crowd', 9, V3, False),
    ('f16_ab_loop', 'Continuous fighter jet afterburner roar heard from behind the nozzle, deep rumble and crackle, '
     'steady, no doppler, no pass-by', 8, None, True),
    ('fighter_cockpit_loop', 'Inside a fighter jet cockpit in flight, steady air conditioning hiss and muffled engine '
     'hum through a helmet, constant', 8, None, True),
    ('airliner_takeoff', 'Twin-engine airliner takeoff from beside the runway: turbofans spool up to full thrust, '
     'buzzsaw fan tone, roar passes and climbs away', 12, V3, False),
    ('airliner_flyover', 'Large twin-engine passenger jet passing low overhead on landing approach, fan whine, '
     'airframe rumble, flaps and gear noise, doppler', 9, V3, False),
    ('airliner_cockpit_loop', 'Airliner flight deck at cruise, steady smooth airflow noise, faint distant engine hum, '
     'quiet avionics fans, constant', 8, None, True),
    ('radio_squelch', 'VHF aviation radio push-to-talk click followed by a short squelch noise tail', 1.5, V3, False),
]

# (name, voice id, model, text) — the player is "Gökyüzü 1-2-3" (spelled for English speech), others are fictional
EN = 'eleven_multilingual_v2'
TTS = [
    ('atc_ist_takeoff', 'JBFqnCBsd6RMkjVDRZzb', EN,
     'Gokyoozoo one two three, Istanbul Tower, wind three five zero degrees, one two knots, runway three four left, '
     'cleared for takeoff.'),
    ('atc_pilot_readback', 'nPczCjzI2devNBz1zQrb', EN,
     'Cleared for takeoff, runway three four left, Gokyoozoo one two three.'),
    ('atc_ist_handoff', 'JBFqnCBsd6RMkjVDRZzb', EN,
     'Gokyoozoo one two three, contact Istanbul Departure, one two seven decimal two. Good day.'),
    ('atc_traffic', 'iP95p4xoKVk53GoZ742B', EN,
     'Gokyoozoo one two three, traffic, two o\'clock, eight miles, opposite direction, one thousand feet above.'),
    ('atc_sfo_landing', 'iP95p4xoKVk53GoZ742B', EN,
     'Gokyoozoo one two three, San Francisco Tower, wind two niner zero at one five, runway two eight right, '
     'cleared to land.'),
    ('atc_bg_traffic', 'CwhRBWXzGAHq8TQ4Fs17', EN,
     'Approach, Seagull four zero niner, level one two thousand, with information Kilo.'),
    ('atc_ist_takeoff_tr', 'JBFqnCBsd6RMkjVDRZzb', EN,
     'Gökyüzü bir iki üç, İstanbul Kule, rüzgâr üç beş sıfır derece, on iki knot, pist üç dört sol, kalkış serbest.'),
]


def radio(x, seed=7):
    """Offline preview of the live radio chain: key click, band-pass 350–2800 Hz, soft drive, hiss, squelch tail."""
    rng = np.random.default_rng(seed)
    x = x / (np.max(np.abs(x)) + 1e-9)
    sos = signal.butter(4, [350, 2800], btype='bandpass', fs=SR, output='sos')
    y = signal.sosfilt(sos, x)
    y = np.tanh(2.2 * y) / np.tanh(2.2)
    hiss = signal.sosfilt(sos, rng.standard_normal(len(y))) * 0.02
    y = y + hiss
    click = np.zeros(int(0.03 * SR)); click[:40] = np.hanning(80)[:40] * 0.6
    tail_n = int(0.18 * SR)
    tail = signal.sosfilt(sos, rng.standard_normal(tail_n)) * 0.25 * np.linspace(1, 0, tail_n) ** 2
    out = np.concatenate([click, np.zeros(int(0.04 * SR)), y, tail])
    return 0.8 * out / (np.max(np.abs(out)) + 1e-9)


def write(path, x):
    x = np.clip(np.asarray(x, dtype=float), -1, 1)
    wavfile.write(path, SR, (x * 32767).astype('<i2'))


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(el.ROOT, 'data', 'sf', 'raw', 'trial')
    os.makedirs(out, exist_ok=True)
    for name, prompt, sec, model, loop in SFX:
        x = el.sound_effect(prompt, sec, prompt_influence=0.6, tag=name, model=model, loop=loop)
        write(os.path.join(out, f'{name}.wav'), 0.9 * x / (np.max(np.abs(x)) + 1e-9))
        print('sfx', name, f'{len(x) / SR:.1f}s')
    for name, vid, model, text in TTS:
        x = el.tts(text, vid, model=model, stability=0.6, similarity=0.75, speed=1.08)
        write(os.path.join(out, f'{name}.wav'), 0.9 * x / (np.max(np.abs(x)) + 1e-9))
        write(os.path.join(out, f'{name}_radio.wav'), radio(x))
        print('tts', name, f'{len(x) / SR:.1f}s')
    print(f'new: {el.chars_used()} TTS characters, {el.sfx_seconds():.1f} s of sound effects '
          f'(≈{el.chars_used() + 40 * el.sfx_seconds():.0f} credits)')


if __name__ == '__main__':
    main()
