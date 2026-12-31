"""Original A350-900 game effects. Run gen_a350.py and gen_a350_alerts.py, then encode.py --check a350.
Shaft references: EASA E.111 section 4 (Trent XWB-84), 2700/8200/12600 rpm.
22 blades as in blender/aircraft/a350/trent.py. Spectra, transfer functions and
timings are artistic estimates, not measured cockpit or OEM recordings.
"""
import numpy as np

import gen_airliners as jets
import gen_alerts as tones
import gen_common as air
import gen_mech as mech
from dsp import N, SR, bump, circ_filter, fade, hp, lp, write_wav
from synth import Family, broadband, comp_tone, rumble, thump

XWB = dict(fan_max=2700 / 60, fan_blades=22, hp_max=12600 / 60, n2_idle=.59,
           hpc_blades=(), lpt_blades=(132, 151), side_db=-17, orders_db=-25,
           buzz=dict(irregular=.48, lp_hz=1450), core_hump=285,
           cabin=(39.5, ((1, -9), (2, 0), (3, -1), (4, -4), (5, -6), (7, -10), (11, -17), (22, -17), (23, -21), (44, -26))),
           apu=dict(shaft=697, whine=(4880, 7630), exhaust=870))
LOOPS = {'fan_lo', 'fan_mid', 'fan_hi', 'ip', 'hp', 'buzzsaw', 'jet_lo', 'jet_hi', 'cabin',
         'reverse', 'apu', 'gear_motor', 'flap_motor', 'roll', 'squeal',
         'brake_moan', 'crc', 'c_chord_loop', 'cavalry_loop', 'avionics', 'wind_deck'}


def emit(name, x, level=-20):
    write_wav('a350/' + name + '.wav', x, target_lufs=level, peak_db=-2.5,
              loop=name in LOOPS, soft_limit=name not in ('crc', 'c_chord_loop'))


def shaft(rpm, order, seed):
    n, rng = N(4), np.random.default_rng(seed)
    rotor = Family(n, rng, rpm / 60, wander=.0013, fc=.75)
    y = broadband(n, rng, lambda f: bump(f, rotor.f * order, .65), -5, .06, 3)
    for k, level in [(1, -10), (2, -12), (order, -3), (order + 1, -12), (2 * order, -15)]:
        y += comp_tone(n, rng, rotor.order_phase(k), level, hay=.43, hay_f=rotor.f*k, hay_bw=.009)
    return y


def cabin(x):
    # Short reflections off the glareshield and sidewalls, circular for looped signals.
    y = x + .14 * np.roll(x, N(.0031)) - .07 * np.roll(x, N(.0076))
    return circ_filter(y, lambda f: hp(f, 150, 2) * lp(f, 5400, 2))


def gen():
    for i, (name, n1) in enumerate(jets.FAN_REFS.items()):
        emit('fan_' + name, jets.fan(XWB, n1, 4, 3500+i))
    emit('buzzsaw', jets.buzz(XWB, seed=3503))
    emit('cabin', jets.cabin(XWB, seed=3522))
    emit('ip', shaft(8200, 13, 3504))
    emit('hp', shaft(12600, 19, 3505))
    for i, (band, peak, level) in enumerate([('lo', 345, -4), ('hi', 146, -8)]):
        shape = dict(fpeak=peak, rise=11, fall=16, rough=.06+.03*i)
        emit('jet_'+band, jets.jet(shape, XWB, seed=3506+i, core_db=level))
    rng = np.random.default_rng(3508)
    rev = jets.reverse(XWB, seed=3509)
    emit('reverse', rev + .52*rumble(len(rev), rng, 97, .93, .42, 6))
    emit('apu', jets.apu(XWB, seed=3510))
    emit('avionics', air.avionics(seed=3511))
    emit('wind_deck', circ_filter(air.wind_deck(seed=3512), lambda f: lp(f, 2450, 2)))
    emit('flap_motor', air.hydraulic_motor(N(4), rng, 92, 7, -10, -12, whine_hz=893))
    emit('gear_motor', air.hydraulic_motor(N(4), rng, 48, 9, -9, -8) + .36*rumble(N(4), rng, 81))
    emit('roll', air.roll(seed=3513) + .62*rumble(N(4), rng, 39, .7, .24, 7))
    emit('squeal', air.brake_squeal(seed=3514) + .28*air.brake_squeal(seed=3515))
    emit('brake_moan', mech.brake_moan(3516) + .4*rumble(N(3), rng, 89))
    # Two main bogies and successive axle loads. Nose contact is fired by the sim independently.
    for heavy in (False, True):
        hit = air.touchdown(3517+int(heavy), heavy)
        second = air.touchdown(3519+int(heavy), heavy)
        y = np.pad(hit, (0, N(.14)))
        air.put(y, second, .047 if heavy else .089, .65)
        air.put(y, thump(.44, 43, .13, rng), .061, .48 if heavy else .24)
        emit('touchdown_heavy' if heavy else 'touchdown_light', y, -22)
    for i, (name, make) in enumerate([
        ('flap_lever', air.flap_lever), ('gear_lever', mech.gear_lever),
        ('gear_unlock', air.gear_unlock), ('gear_door', mech.gear_door),
        ('gear_door_shut', mech.gear_door_shut), ('gear_locks', mech.gear_locks),
        ('gear_stow', mech.wheel_stow), ('strut', mech.strut), ('nose_touch', air.nose_touch),
        ('spoiler', air.spoiler_deploy), ('brake_lever', mech.brake_lever),
        ('reverser', air.reverser_unlock), ('thrust_notch', mech.thrust_notch),
        ('engine_out', mech.engine_out), ('engine_light', mech.engine_light)]):
        emit(name, make(3521+i), -24)
    # Caution, warning and altitude cues. Speech and AP disconnect are built in gen_a350_alerts.py.
    chime = tones.chime_partial(1046.5, .58, ((1, 1, .143), (2, .19, .09), (3, .08, .05)))
    emit('single_chime', cabin(fade(chime, .002, .06)), -19)
    pulse = tones.chime_partial(1046.5, .25, ((1, 1, .094), (2, .24, .058), (3, .08, .047)))
    emit('crc', cabin(np.tile(fade(pulse, .002, .022), 8)), -19)
    emit('c_chord', cabin(tones.c_chord()), -20)
    emit('c_chord_loop', cabin(tones.c_chord_loop()), -20)


if __name__ == '__main__':
    gen()
