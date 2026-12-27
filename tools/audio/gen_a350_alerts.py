"""A350-900 flight-deck announcements and autopilot-disconnect effects.

Offline build from the project's licensed English FWC DesignB and Adam WAV
masters, already rendered by gen_voices.py. No TTS calls or OEM samples.
    python tools/audio/gen_a350_alerts.py [path/to/audio/a320neo]
    python tools/audio/encode.py --check a350

Operational references:
  VIR A350 FCOM DSC-34-NAV-60-20 (radio height, TWENTY/TEN RETARD options)
  https://fliphtml5.com/ognnl/wwao/A350-1000-FCOM/3164/
  DSC-22-FG-40-30 and DSC-22-FG-90-120 (low/high cavalry, 0.8 s low).
  Cockpit examples: LH424 to Boston https://www.youtube.com/watch?v=K5V-vMlL-Cs
  and Air Caraibes to Paris https://www.youtube.com/watch?v=e4aC-NmrzAM
  https://aviation.stackexchange.com/questions/54214 (A350-900, 14:50).
The timbre and levels are a game mix, not measurements from those videos.
"""
import argparse
from pathlib import Path

import numpy as np

from dsp import N, OUT, bq, butter, fade, limit_peaks, read_wav, trim_silence, tvec, undb, write_wav
from gen_common import click
from gen_voices import FWC_INTERMEDIATE, FWC_WORDS, pitch_nudge, small_room, speech_level_db

FWS = [*FWC_WORDS, *(f'v_i{h}' for h in FWC_INTERMEDIATE), 'v_speed', 'v_stall']
TERRAIN = ['v_sinkrate', 'v_pullup', 'v_terrain2', 'v_terrain', 'v_toolow_terrain', 'v_toolow_gear',
           'v_toolow_flaps', 'v_dontsink', 'v_glideslope', 'v_glideslope2', 'v_terrainahead_pullup']


def deck(x):
    # One short, fixed impulse response for the speaker above the displays.
    return small_room(x, np.random.default_rng(359),
                      early=((.0024, .14), (.0048, -.105), (.0081, .09), (.013, .065)),
                      tail_db=-23, rt60=.145)


def announcement(x, name):
    # The source words already have a speaker roll-off. Keep their consonants,
    # reduce the low-mid enclosure resonance and bring out 1.5–3 kHz over wind.
    # The final tens in the bank are higher-pitched than the hundreds.
    terrain = name in TERRAIN
    pitch = 1.042 if terrain else .925 if name in ('v_50', 'v_40', 'v_30', 'v_20', 'v_5') else .959
    y = pitch_nudge(trim_silence(x, -43, .012), pitch)
    y = butter(y, 'highpass', 195, 2)
    y = bq(y, 'peak', 490, .9, -2.6)
    y = bq(y, 'peak', 1620, 1.05, 2.9 if terrain else 4.1)
    y = bq(y, 'peak', 2940, 1.6, 2.2)
    y = deck(np.pad(y, (0, N(.048))))
    # Match *active* voice, not overall energy including the GPWS pauses.
    y *= undb(-18.6 - speech_level_db(y))
    return fade(limit_peaks(y, -2.5, .72), .003, .024)


def cavalry():
    # Airbus-family pulse pattern (research/alerts_logic.md §A5). Synthesize
    # only the audible odd partials, and taper each switch to avoid clicks.
    t = tvec(N(.04))
    steps = []
    for hz in (1660, 830, 1660, 830, 1660):
        phase = 2 * np.pi * hz * t
        y = sum(np.sin(k * phase) / k for k in (1, 3, 5, 7) if k * hz < 6300)
        steps.append(fade(y, .001, .001))
    burst = np.concatenate([*steps, np.zeros(N(.2))])
    return fade(deck(butter(burst, 'lowpass', 3950, 3)), .001, .025)


def gen(source=Path(OUT) / 'a320neo'):
    # Fail before writing anything if the licensed source pack is missing.
    inputs = {name: Path(source) / (name + '.wav') for name in FWS + TERRAIN}
    missing = [str(f) for f in inputs.values() if not f.is_file()]
    if missing:
        raise FileNotFoundError(f'Need the project voice masters, missing {missing[0]}')
    words = {name: announcement(read_wav(f), name) for name, f in inputs.items()}
    for height in (20, 10):
        # A combined call holds one voice slot. Reuse the exact same word on
        # later RETARD repetitions without replaying the height.
        words[f'v_{height}_retard'] = np.concatenate([words[f'v_{height}'], words['v_retard']])
    for name, y in words.items():
        write_wav(f'a350/{name}.wav', y, peak_db=-2.5)

    # The game's deliberate handover is one completed action. The involuntary
    # alert loops at the higher level until acknowledged by the existing mixer.
    burst = cavalry()
    write_wav('a350/cavalry.wav', np.tile(burst, 2), target_lufs=-25, peak_db=-3)
    write_wav('a350/cavalry_loop.wav', burst, target_lufs=-20, peak_db=-3, loop=True, soft_limit=False)
    switch = click(3590, soft=True) + .4 * np.roll(click(3591), N(.058))
    write_wav('a350/ap_button.wav', fade(switch, .0002, .012), target_lufs=-31, peak_db=-5)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', nargs='?', type=Path, default=Path(OUT) / 'a320neo')
    gen(parser.parse_args().source)
