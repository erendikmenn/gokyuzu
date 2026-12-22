"""Fighter engine + cockpit loops: F-16C and KAAN (F110-GE-129), F-22A (F119-PW-100), F-35A (F135-PW-100),
NF-5A 2000 (J85-CAN-15) and F-4E 2020 (J79-GE-17).

Layers per aircraft (assets/audio/<id>/):
  whine_lo / whine_mid / whine_hi  tones of the fan (turbofans) or of the one shaft (turbojets): blade passing + harmonics,
                                   shaft-order sidebands, broadband, buzz-saw of the supersonic tips
  core                             turbofans: HP compressor whistle and accessory gearbox; they follow the other shaft
  roar_lo / roar_hi                jet mixing noise at idle / military power (turbulence roughness, steepened fronts)
  ab                               afterburner roar (deep, shocks = crackle, low-frequency pops, pulsing)
  howl                             F-4: the J79's nozzle-gap resonance at part power
  ab_lightoff, ab_out              one-shots
  rumble                           combustion / structure-borne low end (mostly cockpit)
  ecs                              cockpit ECS air hiss
  breath                           oxygen-mask breathing (optional layer)
Runtime pitch: rate = n / ref on the shaft-speed scale of WHINE_REFS (profiles/fighter.js), so a tone glides through the
crossfade of two loops on one line instead of two.

Shaft speeds: J79-GE-17 5,000 rpm at idle, 7,685 at 100 %; J85 16,500 rpm rated (NASA TM X-3017). The fan and HP speeds of
the F110, F119 and F135 and every blade number are estimates: no open source gives them.
KAAN: the prototypes and first blocks fly two F110-GE-129 (Defense News and Key.Aero, February 2024), so its whine is
the F-16's; the two jets merge aft of the tail into one plume 1.4 times as wide, which peaks lower.
"""
import sys

import numpy as np

from dsp import (N, SR, bump, circ_filter, hp, lp, peak_db, spectral_noise, tvec, undb, write_wav, slow_noise,
                 place_events, poisson_times, fade, soft_clip, exp_decay)
from synth import (Family, am_env, band_am, broadband, buzzsaw, comp_tone, crackle, fan_tones, jet_noise, lf_pops,
                   rumble, steepen, thump, noise_burst, loop_len)

TAU = 2 * np.pi
WHINE_REFS = {'lo': 0.30, 'mid': 0.62, 'hi': 0.95}

ENGINES = {
    'f16': dict(  # F110-GE-129
        fan_max=125.0, fan_blades=32, hp_max=240.0, n2_idle=0.62, hpc_blades=(38, 53), acc_orders=(5.37, 11.9),
        bb_centre=1.5, buzz_db=-11, orders_db=-30, side_db=-17, seed=16,
        roar_lo=dict(fpeak=420, rise=12, fall=12, rough=0.22), roar_hi=dict(fpeak=210, rise=10, fall=14, rough=0.32, shock=0.03),
        ab=dict(fpeak=180, rise=9, fall=13, shock=0.09, pops_rate=7, pops_db=-14, lf=48),
        rumble_f0=52,
    ),
    'f22': dict(  # F119-PW-100: larger mass flow, slower fan, deeper and heavier
        fan_max=108.0, fan_blades=28, hp_max=228.0, n2_idle=0.60, hpc_blades=(36, 47), acc_orders=(4.83, 10.4),
        bb_centre=1.35, buzz_db=-8, orders_db=-26, side_db=-15, seed=22,
        roar_lo=dict(fpeak=330, rise=12, fall=12.5, rough=0.25), roar_hi=dict(fpeak=165, rise=10, fall=14.5, rough=0.36, shock=0.04),
        ab=dict(fpeak=150, rise=9, fall=13.5, shock=0.10, pops_rate=9, pops_db=-14, lf=42),
        rumble_f0=43,
    ),
    'kaan': dict(  # two F110-GE-129 side by side: the F-16's engine, one wide plume
        whine=False, seed=57,
        roar_lo=dict(fpeak=300, rise=12, fall=12.5, rough=0.26), roar_hi=dict(fpeak=150, rise=10, fall=14, rough=0.36, shock=0.035),
        ab=dict(fpeak=128, rise=9, fall=13, shock=0.10, pops_rate=11, pops_db=-13, lf=40),
        rumble_f0=46,
    ),
    'f35': dict(  # F135-PW-100: the largest and most powerful fighter engine, one deep jet with the strongest crackle
        fan_max=100.0, fan_blades=28, hp_max=205.0, n2_idle=0.62, hpc_blades=(34, 44), acc_orders=(6.21, 14.7),
        bb_centre=1.2, buzz_db=-14, orders_db=-22, side_db=-12, seed=35,
        roar_lo=dict(fpeak=260, rise=12, fall=12, rough=0.3), roar_hi=dict(fpeak=125, rise=9, fall=13, rough=0.42, shock=0.06),
        ab=dict(fpeak=105, rise=8.5, fall=12.5, shock=0.15, pops_rate=13, pops_db=-11, lf=34),
        rumble_f0=36,
    ),
    'nf5': dict(  # J85-CAN-15: 0.41 m inlet, one fast shaft: the scream; a thin, high jet
        shaft=275.0, blades=(31, 60), refs=(0.50, 0.75, 1.0), stage_db=(0, -9), side_db=-16, orders_db=-24, bb_centre=0.8, bb_db=-6,
        buzz_db=-13, seed=5,
        roar_lo=dict(fpeak=900, rise=12, fall=12, rough=0.2), roar_hi=dict(fpeak=460, rise=11, fall=13, rough=0.3, shock=0.025),
        ab=dict(fpeak=390, rise=10, fall=13, shock=0.055, pops_rate=5, pops_db=-18, lf=72),
        rumble_f0=78,
    ),
    'f4': dict(  # J79-GE-17: one shaft with 17 stages, a hard, hot, slightly torn jet without bypass air
        shaft=128.1, blades=(21, 34, 46), refs=(0.65, 0.82, 1.0), stage_db=(0, -4, -9), side_db=-14, orders_db=-22, bb_centre=1.3, bb_db=-6,
        buzz_db=-7, seed=79, howl=(455, 1.0),
        roar_lo=dict(fpeak=380, rise=12, fall=11.5, rough=0.32), roar_hi=dict(fpeak=230, rise=10, fall=11.5, rough=0.44, shock=0.05),
        ab=dict(fpeak=170, rise=9, fall=11.5, shock=0.12, pops_rate=10, pops_db=-12, lf=46),
        rumble_f0=50,
    ),
}


def whine(eng, n1, L=4.0, seed=0):
    """Fan of a turbofan at the speed n1 (0..1)."""
    n = N(L)
    rng = np.random.default_rng(seed)
    fan = Family(n, rng, eng['fan_max'] * n1, wander=0.0025, fc=0.6)
    hi_power = np.clip((n1 - 0.55) / 0.4, 0, 1)
    y = fan_tones(n, rng, fan, eng['fan_blades'],
                  harmonics=[(1, 0), (2, -7 + 2 * hi_power), (3, -16)],
                  sidebands=[(1, eng['side_db']), (2, eng['side_db'] - 6), (3, eng['side_db'] - 11)],
                  orders=[(k, eng['orders_db'] - 2 * k + rng.uniform(-3, 3)) for k in range(1, 7)],
                  hay=0.35 + 0.2 * hi_power)
    # fan broadband hump around ~1.5x BPF, rising with power
    bpf = fan.f * eng['fan_blades']
    y += broadband(n, rng, lambda f: bump(f, bpf * eng['bb_centre'], 1.3) * hp(f, 150, 2), level_db=-9 + 5 * n1,
                   am_depth=0.15, am_fc=1.5)
    # fighter fans also buzz from the inlet at high power (supersonic tips)
    if n1 > 0.8:
        y += buzzsaw(n, rng, fan, eng['fan_blades'], level_db=eng['buzz_db'], lp_hz=4000, kmax_hz=8000)
    return y


CORE_REF = 0.7


def core(eng, L=4.0, seed=0):
    """HP compressor whistle (stages 1 + 2) and accessory gearbox: prominent at idle, masked at high power."""
    n = N(L)
    rng = np.random.default_rng(seed)
    hpf = Family(n, rng, eng['hp_max'] * (eng['n2_idle'] + (1 - eng['n2_idle']) * CORE_REF), wander=0.0015, fc=0.9)
    y = np.zeros(n)
    for i, k in enumerate(eng['hpc_blades']):
        y += comp_tone(n, rng, hpf.order_phase(k), -7 * i, hay=0.25, hay_f=hpf.f * k, hay_bw=0.006)
    # accessory gearbox / pump partials (inharmonic w.r.t. both spools)
    for k in eng['acc_orders']:
        y += comp_tone(n, rng, hpf.order_phase(k), -17, hay=0.0, am_depth=0.1)
    return y + broadband(n, rng, lambda f: bump(f, hpf.f * eng['hpc_blades'][0], 0.8), level_db=-9, am_depth=0.15, am_fc=1.5)


def shaft_whine(eng, r, L=4.0, seed=0):
    """Turbojet at the shaft speed r (0..1): every compressor stage sings on the same shaft."""
    n = N(L)
    rng = np.random.default_rng(seed)
    f = Family(n, rng, eng['shaft'] * r, wander=0.002, fc=0.7)
    hi = np.clip((r - 0.7) / 0.3, 0, 1)
    y = fan_tones(n, rng, f, eng['blades'][0], harmonics=[(1, 0), (2, -8)],
                  sidebands=[(1, eng['side_db']), (2, eng['side_db'] - 5), (3, eng['side_db'] - 9)],
                  orders=[(k, eng['orders_db'] - 1.5 * k + rng.uniform(-3, 3)) for k in range(1, 8)], hay=0.3 + 0.2 * hi, hay_bw=0.008)
    for b, d in list(zip(eng['blades'], eng['stage_db']))[1:]:
        if f.f * b < 15000:
            y += comp_tone(n, rng, f.order_phase(b), d - 3 * hi, hay=0.3, hay_f=f.f * b, hay_bw=0.006)
    # blade rows beat against each other: difference tones, the metallic edge of an old compressor
    if len(eng['blades']) > 2:
        for k, d in ((eng['blades'][1] - eng['blades'][0], -13), (eng['blades'][2] - eng['blades'][1], -15)):
            y += comp_tone(n, rng, f.order_phase(k), d, hay=0.2, hay_f=f.f * k, hay_bw=0.01)
    bpf = f.f * eng['blades'][0]
    y += broadband(n, rng, lambda fr: bump(fr, bpf * eng['bb_centre'], 1.2) * hp(fr, 200, 2) * lp(fr, 14000, 3), level_db=eng['bb_db'] + 3 * hi,
                   am_depth=0.15, am_fc=1.5)
    if r > 0.9:
        y += buzzsaw(n, rng, f, eng['blades'][0], level_db=eng['buzz_db'], lp_hz=4500, kmax_hz=9000)
    return y


def howl(f0, L=4.0, seed=0):
    """The J79's howl: exhaust air rushing past the gap between the primary and the secondary nozzle, the way a bottle
    sings when blown across (Smithsonian Air & Space, May 2001); fainter on the F-4 than on the F-104."""
    n = N(L)
    rng = np.random.default_rng(seed)
    a = Family(n, rng, f0, wander=0.008, fc=1.6)
    y = np.zeros(n)
    for k, d in ((1, 0), (2, -5), (3, -9), (4, -15), (5, -19)):
        y += comp_tone(n, rng, a.order_phase(k), d, hay=0.45, hay_f=a.f * k, hay_bw=0.02, am_depth=0.35, am_fc=2.2)
    return y * band_am(n, rng, 0.18, 3, 14) + broadband(n, rng, lambda f: bump(f, f0 * 2, 1.0), -13, 0.3, 3)


def roar(p, L=6.0, seed=0):
    n = loop_len(L)
    rng = np.random.default_rng(seed)
    y = jet_noise(n, rng, p['fpeak'], p['rise'], p['fall'], rough=p['rough'])
    return steepen(y, p['shock']) if p.get('shock') else y


def afterburner(p, L=6.0, seed=0):
    n = loop_len(L)
    rng = np.random.default_rng(seed)
    # irregular pulsing of the whole plume (combustion instability, 2-9 Hz)
    pulse = band_am(n, rng, 0.28, 2, 9)
    y = jet_noise(n, rng, p['fpeak'], p['rise'], p['fall'], rough=0.42, rough_band=(3, 30), split_hz=350,
                  texture=((0.06, 0.6, 5.0), (0.5, 1.2, 3.0))) * pulse
    y += undb(-13) * rumble(n, rng, p['lf'], 0.7, am_depth=0.45, am_fc=6) * pulse
    y += undb(p['pops_db']) * lf_pops(n, rng, p['pops_rate'], p['lf'] * 0.65, p['lf'] * 1.6)
    return steepen(y, p['shock'])


def ab_lightoff(p, seed=0):
    """Light-off: sub thump + whoomp (noise swelling into the AB roar), a couple of zone pops."""
    rng = np.random.default_rng(seed)
    dur = 2.2
    n = N(dur)
    t = tvec(n)
    y = np.zeros(n)
    th = thump(0.6, f0=p['lf'] * 0.7, decay=0.13, rng=rng, click=0.25)
    y[N(0.03):N(0.03) + len(th)] += 1.0 * th
    wh = noise_burst(1.6, rng, lambda f: lp(f, 900, 2) * hp(f, 25, 2) * bump(f, 110, 1.6), attack=0.05, decay=0.45)
    y[N(0.02):N(0.02) + len(wh)] += 0.55 * wh / np.max(np.abs(wh))
    # zone light-offs (stage pops)
    for k, (t0, a) in enumerate([(0.18, 0.5), (0.34, 0.4), (0.52, 0.32)]):
        pk = thump(0.35, f0=p['lf'] * (0.9 + 0.1 * k), decay=0.07, rng=rng, click=0.35)
        i0 = N(t0)
        y[i0:i0 + len(pk)] += a * pk
    y += 0.22 * noise_burst(dur, rng, lambda f: bump(f, p['fpeak'] * 1.6, 1.6), attack=0.06, decay=0.4)
    y = steepen(y, p['shock'] * 1.5) * (1 - np.exp(-t / 0.002))
    y = fade(y, 0.001, 0.4)
    return y


def ab_out(p, seed=0):
    rng = np.random.default_rng(seed)
    y = 0.6 * thump(0.5, f0=p['lf'] * 0.9, decay=0.09, rng=rng, click=0.1)
    wh = noise_burst(0.5, rng, lambda f: lp(f, 600, 2) * hp(f, 30, 2), attack=0.004, decay=0.12)
    y[:len(wh)] += 0.3 * wh / np.max(np.abs(wh))
    return fade(y, 0.001, 0.1)


def ecs(L=5.0, seed=0, tone_hz=3150):
    """Cockpit ECS: conditioned air rushing through the ducts/vents (hiss) + faint cooling-turbine tone."""
    n = N(L)
    rng = np.random.default_rng(seed)
    y = broadband(n, rng, lambda f: (bump(f, 4200, 1.4) + 0.5 * bump(f, 900, 1.2)) * hp(f, 120, 2), 0, 0.06, 0.5)
    fam = Family(n, rng, tone_hz, 0.001)
    y += comp_tone(n, rng, fam.base, -22, hay=0.5, hay_f=fam.f, hay_bw=0.004)
    y += comp_tone(n, rng, fam.base * 2, -32, hay=0.0)
    y += undb(-14) * rumble(n, rng, 180, 0.9, 0.2, 1.0)
    return y


def breath(L=8.0, seed=0):
    """Pressure-demand oxygen mask: inhale = regulator hiss with valve click, exhale = softer, darker hiss."""
    n = N(L)
    rng = np.random.default_rng(seed)
    y = np.zeros(n)
    t0 = 0.0
    cycle = L / 2  # two breaths per loop
    for c in range(2):
        start = c * cycle + rng.uniform(-0.05, 0.05)
        # inhale 1.3 s
        ni = N(1.3)
        ti = np.arange(ni) / SR
        env = np.sin(np.pi * np.clip(ti / 1.3, 0, 1)) ** 0.7
        inh = spectral_noise(ni, lambda f: bump(f, 2600, 1.1) * hp(f, 300, 2), rng) * env
        # valve click at inhale start
        clk = np.zeros(ni)
        k = N(0.004)
        clk[:k] = rng.standard_normal(k) * np.exp(-np.arange(k) / (0.0008 * SR))
        clk = circ_filter(clk, lambda f: bump(f, 3500, 0.8))
        seg = 0.9 * inh + 0.5 * clk / (np.max(np.abs(clk)) + 1e-9)
        y += place_events(n, [N(start)], seg)
        # exhale 1.5 s, starts after a 0.35 s pause
        ne = N(1.5)
        te = np.arange(ne) / SR
        enve = np.sin(np.pi * np.clip(te / 1.5, 0, 1)) ** 1.2
        exh = spectral_noise(ne, lambda f: bump(f, 1100, 1.2) * hp(f, 150, 2), rng) * enve
        y += place_events(n, [N(start + 1.65)], 0.45 * exh)
    return y


def gen(aid):
    eng = ENGINES[aid]
    s = eng['seed']
    print(f'[{aid}]')
    if 'shaft' in eng:
        for i, (name, r) in enumerate(zip(('lo', 'mid', 'hi'), eng['refs'])):
            write_wav(f'{aid}/whine_{name}.wav', shaft_whine(eng, r, 4.0, s * 10 + i), target_lufs=-20, loop=True)
    elif eng.get('whine', True):
        for name, ref in WHINE_REFS.items():
            write_wav(f'{aid}/whine_{name}.wav', whine(eng, ref, 4.0, s * 10 + len(name)), target_lufs=-20, loop=True)
        write_wav(f'{aid}/core.wav', core(eng, 4.0, s * 10 + 1), target_lufs=-20, loop=True)
    if 'howl' in eng:
        write_wav(f'{aid}/howl.wav', howl(eng['howl'][0], 4.0, s * 10 + 2), target_lufs=-20, loop=True)
    write_wav(f'{aid}/roar_lo.wav', roar(eng['roar_lo'], 5.0, s * 10 + 3), target_lufs=-20, loop=True)
    write_wav(f'{aid}/roar_hi.wav', roar(eng['roar_hi'], 6.0, s * 10 + 4), target_lufs=-20, loop=True)
    write_wav(f'{aid}/ab.wav', afterburner(eng['ab'], 6.0, s * 10 + 5), target_lufs=-20, loop=True)
    write_wav(f'{aid}/ab_lightoff.wav', ab_lightoff(eng['ab'], s * 10 + 6), target_lufs=-16)
    write_wav(f'{aid}/ab_out.wav', ab_out(eng['ab'], s * 10 + 7), target_lufs=-22)
    n = N(5.0)
    rng = np.random.default_rng(s * 10 + 8)
    write_wav(f'{aid}/rumble.wav', rumble(n, rng, eng['rumble_f0'], 0.75, 0.3, 4.0), target_lufs=-24, loop=True)
    if aid in ('f16', 'f22'):                       # (the other fighters use one of these two: profiles/fighter.js)
        write_wav(f'{aid}/ecs.wav', ecs(5.0, s * 10 + 9, 3150 if aid == 'f16' else 2780), target_lufs=-20, loop=True)
        write_wav(f'{aid}/breath.wav', breath(8.0, s * 10 + 11), target_lufs=-24, loop=True)


if __name__ == '__main__':
    for a in (sys.argv[1:] or ENGINES.keys()):
        gen(a)
