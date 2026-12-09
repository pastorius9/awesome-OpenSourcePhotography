#!/usr/bin/env python3
"""Sound design and score for CHAIN REACTION II.

The idea: every slab of the line is 1.5 times the one before, and 3:2 is a perfect fifth, so the line is an
instrument: each strike rings a fifth below the last. Folded into octaves, the fifty strikes from the 12 mm ivory
domino on the table to the 5 000 km slab walk round the circle of fifths, every note the dominant of the next — a
chain of resolutions that never arrives. A Shepard pad under it keeps falling and never gets lower. In space the
strikes have no sound, only their notes (a celesta). The orrery is a music box. On the way home the pad turns and
climbs, and when the cube finally drops into the tea, the chain resolves: C major, as it began.

Everything is synthesized here (modal impacts, filtered noise, a few simple instruments, synthetic rooms).
    python3 tools/sound2.py [cues=out/audio2/cues.json] [out=out/audio2/soundtrack.wav]
"""
import json
import os
import sys
import wave

import numpy as np
from scipy import signal

SR = 48000
CUES = sys.argv[1] if len(sys.argv) > 1 else 'out/audio2/cues.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'out/audio2/soundtrack.wav'
rng = np.random.default_rng(1209)
C = json.load(open(CUES))
DUR = C['DUR']
NS = int(DUR * SR) + SR
cam = np.array(C['cam'])          # F S speed shot px py pz fx fy fz rx ry rz focal fade
shots = C['shots']
EV = C['events']


def cam_at(F):
    i = min(max(F * C['HZ'], 0.0), len(cam) - 1.001)
    i0 = int(i); w = i - i0
    return cam[i0] * (1 - w) + cam[i0 + 1] * w


def shot_at(F):
    return shots[int(cam_at(F)[3] + 0.5)]


def speed_at(F):
    return float(cam_at(F)[2])


# ── buses ──
sfx_in = np.zeros((2, NS))     # interior (kitchen room)
sfx_out = np.zeros((2, NS))    # exterior (garden, valley: open air, a mountain echo)
dry = np.zeros((2, NS))        # no room (space, Moon, very close)
mus = np.zeros((2, NS))        # score (hall)


def put(bus, x, F, gain=1.0, pan=0.0):
    """mix mono x into bus at film time F, constant-power pan (−1 left … 1 right)"""
    i0 = int(round(F * SR))
    if i0 >= NS or len(x) == 0:
        return
    if i0 < 0:
        x = x[-i0:]; i0 = 0
    n = min(len(x), NS - i0)
    a = (pan + 1) * np.pi / 4
    bus[0, i0:i0 + n] += x[:n] * gain * np.cos(a)
    bus[1, i0:i0 + n] += x[:n] * gain * np.sin(a)


def tt(dur):
    return np.arange(int(dur * SR)) / SR


def lp(x, fc, order=2):
    fc = min(fc, SR * 0.45)
    b, a = signal.butter(order, fc / (SR / 2), 'low')
    return signal.lfilter(b, a, x)


def hp(x, fc, order=2):
    b, a = signal.butter(order, fc / (SR / 2), 'high')
    return signal.lfilter(b, a, x)


def bp(x, f0, q):
    b, a = signal.iirpeak(min(f0, SR * 0.45) / (SR / 2), q)
    return signal.lfilter(b, a, x)


def modal(partials, dur, phase=True):
    """partials: [(freq, amp, decay_s)]"""
    t = tt(dur); y = np.zeros_like(t)
    for f, a, d in partials:
        if f >= SR * 0.45:
            continue
        y += a * np.exp(-t / d) * np.sin(2 * np.pi * f * t + (rng.uniform(0, 6.28) if phase else 0))
    return y


def burst(dur, decay, fc_lo=200, fc_hi=8000):
    t = tt(dur); n = rng.standard_normal(len(t)) * np.exp(-t / decay)
    return lp(hp(n, fc_lo), fc_hi)


def mixin(a, b, i0=0):
    """a + b with b starting at sample i0; the result is as long as both need"""
    out = np.zeros(max(len(a), i0 + len(b)))
    out[:len(a)] += a
    out[i0:i0 + len(b)] += b
    return out


def slowed(x, s):
    """play x at speed s (pitch and duration): resample"""
    if abs(s - 1) < 0.02:
        return x
    n = int(len(x) / s)
    return np.interp(np.arange(n) * s, np.arange(len(x)), x)


# ── the circle of fifths ──
C0 = 16.3516


def pc(n):          # pitch class (semitones above C) of chain index n: each slab a fifth below the last
    return (-7 * n) % 12


def note(n, octave):
    return C0 * 2 ** (octave + pc(n) / 12)


def listener(F, p, units=1.0):
    """gain, pan, distance for a source at set position p (metres)"""
    c = cam_at(F)
    d = np.array(p) - c[4:7]
    dist = float(np.linalg.norm(d)) + 1e-6
    pan = float(np.clip(np.dot(d / dist, c[10:13]) * 1.2, -0.85, 0.85))
    return dist, pan


# ── instruments ──
def click(f, s=1.0):
    """an ivory domino striking the next: a hard tock with a short pitched ring"""
    x = modal([(f, 0.5, 0.05), (f * 2.76, 0.3, 0.025), (f * 5.4, 0.15, 0.012), (f * 8.9, 0.08, 0.006)], 0.35)
    x = mixin(x, burst(0.05, 0.004, 1500, 12000) * 0.5)
    return slowed(x, s) * 0.5


def thud(f, size=1.0):
    x = modal([(f, 0.7, 0.12 * size), (f * 1.6, 0.4, 0.08 * size), (f * 2.3, 0.2, 0.05 * size)], 0.8 * size)
    return mixin(x, lp(burst(0.15, 0.02, 60, 3000), 1800) * 0.6)


def knock(n, i):
    """garden domino (wood-like lacquered slab), pitched on the circle"""
    oc = 5.4 - 0.25 * i
    f = note(n, int(np.floor(oc)))
    sz = 1 + i * 0.25
    x = modal([(f, 0.6, 0.18 * sz), (f * 2.01, 0.25, 0.1 * sz), (f * 3.9, 0.12, 0.05 * sz), (f * 0.5, 0.3, 0.12 * sz)], 1.5 * sz)
    return mixin(x, lp(burst(0.2, 0.015 * sz, 80, 6000), 2500) * 0.7)


def gong(n, i):
    """valley giant: a boom (air pushed out from under it), the ground's thud and a deep bell tone"""
    oc = max(1.0, 3.6 - 0.16 * (i - 10))
    f = note(n, int(np.floor(oc)))
    L = 2.5 + 0.25 * (i - 10)
    t = tt(L + 1)
    boom = lp(rng.standard_normal(len(t)), 90) * np.exp(-t / (0.35 + 0.05 * (i - 10))) * 3.0
    boom += np.sin(2 * np.pi * 38 * t * (1 - 0.15 * t / (L + 1))) * np.exp(-t / 0.5) * 0.8
    bell = modal([(f, 0.5, L * 0.6), (f * 2.0, 0.22, L * 0.35), (f * 2.76, 0.14, L * 0.25), (f * 4.07, 0.08, L * 0.15), (f * 0.5, 0.25, L * 0.4)], L + 1)
    return boom + bell * 0.9


def celesta(f, dur=4.0, bright=1.0):
    x = modal([(f, 0.6, dur * 0.5), (f * 2, 0.25 * bright, dur * 0.25), (f * 3, 0.08 * bright, dur * 0.12), (f * 4.2, 0.05 * bright, 0.15)], dur)
    t = tt(dur); x *= np.minimum(1, t / 0.003)
    return x * 0.5


def musicbox(f):
    x = modal([(f, 0.6, 0.9), (f * 3.0, 0.15, 0.25), (f * 5.6, 0.08, 0.08), (f * 9.9, 0.04, 0.03)], 1.6)
    return x * 0.35


def porcelain(f, dur=1.6):
    return mixin(modal([(f, 0.5, dur * 0.5), (f * 1.52, 0.35, dur * 0.4), (f * 2.41, 0.2, dur * 0.25), (f * 3.6, 0.1, dur * 0.15)], dur), burst(0.02, 0.002, 3000, 16000) * 0.3)


def bell_ring(dur, f=2350, rate=17.0):
    """the alarm clock: a hammer between two bells"""
    out = np.zeros(int((dur + 1.5) * SR))
    k = 0
    for tk in np.arange(0, dur, 1 / rate):
        ff = f if k % 2 == 0 else f * 1.06
        x = modal([(ff, 0.4, 0.5), (ff * 2.32, 0.2, 0.25), (ff * 0.71, 0.15, 0.3), (ff * 3.9, 0.08, 0.08)], 1.2)
        i0 = int(tk * SR); out[i0:i0 + len(x)] += x[:len(out) - i0] * (0.85 + 0.15 * rng.uniform())
        k += 1
    return out * 0.25


def whoosh(dur, f0, f1, q=2.0):
    t = tt(dur); n = rng.standard_normal(len(t))
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    out = np.zeros_like(n)
    seg = 2048
    for s0 in range(0, len(n), seg):
        u = s0 / len(n); f = f0 * (f1 / f0) ** u
        out[s0:s0 + seg] = bp(n[max(0, s0 - 4096):s0 + seg], f, q)[-len(n[s0:s0 + seg]):]
    return out * env


def chirp_bird(F, gain, pan, bus):
    """a small bird phrase"""
    k = rng.integers(2, 6); t0 = 0.0
    base = rng.uniform(2600, 5200)
    for _ in range(k):
        d = rng.uniform(0.04, 0.12); t = tt(d)
        f = base * (1 + 0.25 * np.sin(np.pi * t / d) * rng.choice([-1, 1])) + rng.uniform(-300, 300)
        ph = 2 * np.pi * np.cumsum(f) / SR
        x = np.sin(ph) * np.sin(np.pi * t / d) ** 2
        put(bus, x, F + t0, gain, pan); t0 += d + rng.uniform(0.02, 0.09)


def shepard(pcs, dur, fc=240.0, sig=1.05, detune=0.0025):
    """a chord of Shepard tones (octave-spread partials under a fixed bell curve): pitch classes pcs"""
    t = tt(dur); y = np.zeros_like(t)
    for p in pcs:
        for o in range(1, 10):
            f = C0 * 2 ** (o + p / 12)
            g = np.exp(-0.5 * (np.log2(f / fc) / sig) ** 2)
            if g < 0.01 or f > 9000:
                continue
            for dv in (-1, 1):
                y += g * np.sin(2 * np.pi * f * (1 + dv * detune) * t + rng.uniform(0, 6.28)) * 0.5
    return y


# ── events ──
strikes = [e for e in EV if e['kind'] == 'strike']
space_shots = {'stratos', 'orbit', 'fling', 'coast', 'moon', 'quake', 'homeward'}
for e in EV:
    F, k = e['F'], e['kind']
    s = speed_at(F)
    sp = max(0.12, s) ** 0.5
    if k in ('click', 'click_book'):
        n = e['k'] - 8
        put(sfx_in, click(note(n, 6), sp), F, 0.55 if k == 'click' else 0.6, -0.2 + 0.08 * e['k'])
        put(mus, celesta(note(n, 5), 3.0, 0.6), F, 0.10, -0.1 + 0.05 * e['k'])
    elif k == 'book_thud':
        put(sfx_in, slowed(thud(note(-2, 3), 1.0), sp), F, 0.45, 0.15)
        put(mus, celesta(note(-2, 5), 3.0, 0.6), F, 0.10)
    elif k == 'book_spoon':
        put(sfx_in, slowed(thud(note(-1, 3), 1.3), sp), F, 0.5, 0.2)
        put(sfx_in, slowed(porcelain(3300, 0.6), sp) * 0.4, F + 0.02, 0.5, 0.2)
        put(mus, celesta(note(-1, 5), 3.0, 0.6), F, 0.10)
    elif k == 'launch':
        put(sfx_in, slowed(whoosh(0.35, 900, 2500, 3), sp), F, 0.25, 0.1)
    elif k == 'tink':
        put(sfx_in, slowed(porcelain(4186.0 * 0.5 * 2 ** (7 / 12) * 2, 1.8), sp), F, 0.25, 0.1)
    elif k == 'land0':
        put(sfx_out, slowed(click(note(0, 5), 1.0), 0.6), F, 0.4, 0.0)
    elif k == 'strike':
        i, n = e['i'], e['i']
        if e['set'] == 'space' or i >= 22:
            # no air: the strike is only its note
            oc = 6 if i < 34 else 5
            put(mus, celesta(note(n, oc), 5.0, 1.0), F, 0.20 if e['shot'] != 'orbit' else 0.15, float(np.clip(rng.normal(0, 0.3), -0.6, 0.6)))
            continue
        p = [e['x'], e['y'] + e['h'] * 0.4, e['z']]
        dist, pan = listener(F, p)
        loud = (e['h'] / 0.3) ** 0.55
        g = min(1.2, loud / (1 + dist / 6.0)) * 0.9
        delay = min(dist / 343.0, 0.9)
        x = knock(n, i) if i < 10 else gong(n, i)
        x = lp(x, 18000 / (1 + dist / 400))
        rate = e.get('rate', 1.0)
        x = slowed(x, max(0.3, min(1.0, rate)) ** 0.5) if rate < 0.95 else x
        put(sfx_out, x, F + delay, g, pan)
        if i >= 10:
            # the valley answers: echoes off the mountains
            for k2, (dt, a) in enumerate([(1.7, 0.25), (2.9, 0.14), (4.4, 0.07)]):
                put(sfx_out, lp(x, 1200), F + delay + dt, g * a, -pan * 0.6)
    elif k == 'alarm_on':
        put(sfx_in, bell_ring(11.95 - F, 2350, 17), F, 0.42, -0.35)
    elif k == 'alarm2_on':
        y = bell_ring(113.6 - F, 2350, 17)
        y[int((113.6 - F) * SR):] = 0
        put(sfx_in, y, F, 0.55, -0.1)
    elif k == 'bell_on':
        # the crossing bell: rings while the barrier is down
        dur = 40.85 - F
        y = np.zeros(int((dur + 1) * SR))
        for tk in np.arange(0, dur, 0.42):
            x = modal([(1480, 0.4, 0.6), (1480 * 2.4, 0.2, 0.3), (1480 * 0.6, 0.1, 0.4)], 0.9)
            i0 = int(tk * SR); y[i0:i0 + len(x)] += x[:len(y) - i0]
        for a, b in [(37.8, 41.0)]:
            pass
        put(sfx_out, lp(y, 6000), F, 0.12, 0.3)
    elif k == 'barrier':
        put(sfx_out, thud(140, 0.4) * 0.5, F, 0.15, 0.25)
    elif k == 'toot':
        t = tt(0.5)
        x = (signal.sawtooth(2 * np.pi * 415 * t) + signal.sawtooth(2 * np.pi * 523 * t)) * np.minimum(1, t / 0.02) * np.minimum(1, (0.5 - t) / 0.05)
        x = lp(x, 2500) * 0.15
        put(sfx_out, x, F, 0.25, 0.0); put(sfx_out, x[:int(0.2 * SR)], F + 0.62, 0.25, 0.0)
    elif k == 'gust':
        t = tt(3.0); x = lp(rng.standard_normal(len(t)), 600) * np.sin(np.pi * t / 3.0) ** 2
        put(sfx_out, x, F - 0.4, 0.35, -0.3)
    elif k == 'moon_thud':
        # felt through the ground: a soft low knock
        t = tt(0.6); x = mixin(np.sin(2 * np.pi * 55 * t) * np.exp(-t / 0.08) * e['a'], lp(burst(0.3, 0.03, 30, 400), 300) * 0.4 * e['a'])
        put(dry, x, F, 0.5, 0.0)
    elif k == 'moth_off':
        dur = 85.6 - F
        t = tt(dur); wb = np.sin(2 * np.pi * np.cumsum(np.full(len(t), 14.0)) / SR) ** 2
        x = bp(rng.standard_normal(len(t)), 420, 1.5) * wb * np.minimum(1, t / 0.3) * np.minimum(1, (dur - t) / 0.4)
        put(sfx_in, x, F, 0.10, -0.2)
    elif k == 'orrery_bump':
        put(sfx_in, mixin(porcelain(2900, 1.2) * 0.6, thud(600, 0.2) * 0.2), F, 0.25, 0.1)
        # the moon arm whirring round: a small mechanical buzz, slowing
        dur = 4.0; t = tt(dur); rate = 9 * np.exp(-t * 0.85) + 0.3
        ph = np.cumsum(rate) / SR
        ticks = (np.mod(ph, 1.0) < 0.04).astype(float)
        x = lp(ticks * rng.standard_normal(len(t)), 5000) * np.exp(-t / 2.0)
        put(sfx_in, x, F, 0.12, 0.1)
    elif k == 'quake':
        t = tt(3.0); x = lp(rng.standard_normal(len(t)), 70, 4) * np.exp(-t / 0.9) * 4 + np.sin(2 * np.pi * 31 * t) * np.exp(-t / 0.6)
        put(dry, x, F, 0.55, 0.0)
    elif k == 'kick':
        t = tt(1.2); x = lp(rng.standard_normal(len(t)), 120, 4) * np.exp(-t / 0.25) * 3
        put(dry, x, F, 0.5, 0.0)
        put(dry, whoosh(0.8, 300, 2500, 2.5) * 0.6, F, 0.3, 0.0)
    elif k == 'reentry_on':
        dur = 91.8 - F; t = tt(dur)
        u = t / dur
        n = rng.standard_normal(len(t))
        x = np.zeros_like(n)
        for s0 in range(0, len(n), 4096):
            fc = 150 * (3500 / 150) ** (s0 / len(n))
            x[s0:s0 + 4096] = lp(n[max(0, s0 - 8192):s0 + 4096], fc)[-len(n[s0:s0 + 4096]):]
        crack = (rng.uniform(size=len(t)) < 0.0015 * u) * rng.standard_normal(len(t)) * 3
        x = (x * 2.5 + hp(crack, 800)) * u ** 1.6
        put(dry, x, F, 0.32, 0.0)
    elif k == 'meteor':
        # electrophonic hiss, heard with the light (a real, rare effect), and the valley's air
        dur = 3.3; t = tt(dur); env = np.minimum(1, t / 0.15) * np.exp(-np.maximum(0, t - 2.2) / 0.3)
        x = hp(rng.standard_normal(len(t)), 3000) * env * 0.06
        put(sfx_out, x, F, 1.0, 0.2)
    elif k == 'meteor_flare':
        put(sfx_out, hp(burst(0.5, 0.12, 2000, 12000), 2500) * 0.3, F, 0.4, 0.3)
    elif k == 'home_whoosh':
        put(sfx_in, slowed(whoosh(0.5, 400, 3000, 2.0), 0.35), F - 0.3, 0.35, 0.3)
    elif k == 'tink2':
        # the same porcelain note as the first tink, a little closer: in the hush after the sky it needs no more level
        put(sfx_in, slowed(porcelain(4186.0 * 0.5 * 2 ** (7 / 12) * 2, 1.8), 0.36), F, 0.2, 0.1)
    elif k == 'plop':
        t = tt(0.12)
        f = 650 + 900 * (t / 0.12) ** 1.5
        x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.04) + burst(0.12, 0.02, 300, 5000) * 0.6
        put(sfx_in, slowed(x, 0.36) * 1.2, F, 0.42, 0.0)
        t = tt(1.5); sp2 = lp(rng.standard_normal(len(t)), 1800) * np.exp(-t / 0.35)
        put(sfx_in, sp2, F + 0.05, 0.09, 0.0)

# ── the clock's tick before the alarm, the room, the birds, the wind ──
for tk in np.arange(0.35, 5.0, 0.5):
    put(sfx_in, click(3400, 1.0), tk, 0.06, -0.4)
for a, b, bus, dens, g in [(0, 22.6, sfx_in, 0.5, 0.03), (22.6, 35, sfx_out, 1.2, 0.07), (35, 48.5, sfx_out, 0.6, 0.05),
                           (77, 84.4, sfx_in, 0.4, 0.025), (91.8, 96.4, sfx_out, 0.7, 0.05), (96.4, 113.6, sfx_in, 0.5, 0.03)]:
    tt0 = a
    while tt0 < b - 1:
        chirp_bird(tt0, g * rng.uniform(0.5, 1.0), float(rng.uniform(-0.7, 0.7)), bus)
        tt0 += rng.exponential(1 / dens)
# wind: garden (light), valley, peaks (strong), stratos (thin)
T = np.arange(NS) / SR
wind_env = np.interp(T, [0, 22.4, 22.6, 35, 48.5, 49, 57, 59, 61, 91.8, 92, 96.3, 96.4, 120],
                     [0, 0, 0.25, 0.3, 0.35, 0.8, 0.9, 0.3, 0, 0, 0.25, 0.25, 0, 0])
wind = lp(rng.standard_normal(NS), 500, 2) * 0.35
wmod = 0.7 + 0.3 * np.sin(2 * np.pi * 0.13 * T) * np.sin(2 * np.pi * 0.07 * T + 1)
sfx_out[0] += wind * wind_env * wmod
sfx_out[1] += np.roll(wind, 1931) * wind_env * wmod
room_env = np.interp(T, [0, 22.5, 22.6, 76.9, 77, 84.4, 84.5, 96.3, 96.4, 113.6, 114], [1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0])
room = lp(rng.standard_normal(NS), 250) * 0.02
sfx_in[0] += room * room_env; sfx_in[1] += np.roll(room, 977) * room_env

# ── the score: a Shepard pad on the current note of the chain ──
changes = [(0.0, None)]
for e in EV:
    if e['kind'] == 'click':
        changes.append((e['F'], e['k'] - 8))
    elif e['kind'] == 'click_book':
        changes.append((e['F'], -3))
    elif e['kind'] == 'book_thud':
        changes.append((e['F'], -2))
    elif e['kind'] == 'book_spoon':
        changes.append((e['F'], -1))
    elif e['kind'] == 'strike':
        changes.append((e['F'], e['i']))
# the fling: the chord is held; coast and Moon: only a high, thin fifth; the orrery: none (the music box plays)
# home: the pad turns round and climbs back up the circle to C
home_ns = [41, 40, 38, 36, 34, 31, 28, 24, 19, 14, 9, 5, 2, 1, 0]
for k2, n in enumerate(home_ns):
    changes.append((87.6 + k2 * (98.96 - 87.6) / len(home_ns), n))
changes.append((98.96, 'home'))
changes.sort(key=lambda c: c[0])
pad_gain = np.interp(T, [0, 5, 7.3, 12, 21, 30, 45, 57, 61, 66, 68, 69.6, 70.5, 77, 87.6, 91.8, 92, 96.4, 98.9, 99.6, 106, 108.6, 108.8, 120],
                     [0, 0, 0.25, 0.3, 0.35, 0.45, 0.55, 0.6, 0.55, 0.65, 0.8, 0.0, 0.0, 0.0, 0.25, 0.55, 0.35, 0.3, 0.3, 0.7, 0.45, 0.25, 0.0, 0.0])
pad = np.zeros(NS)
for k2, (t0, n) in enumerate(changes):
    if n is None:
        continue
    t1 = changes[k2 + 1][0] if k2 + 1 < len(changes) else DUR
    if n == 'home':
        # C major, a real chord now (not a Shepard tone): C3 G3 C4 E4 G4 C5
        dur = DUR - t0
        x = np.zeros(int(dur * SR))
        for f, a in [(130.81, 0.5), (196.0, 0.35), (261.63, 0.4), (329.63, 0.3), (392.0, 0.22), (523.25, 0.15)]:
            tq = tt(dur)
            x += a * (np.sin(2 * np.pi * f * tq) + 0.5 * np.sin(2 * np.pi * f * 1.003 * tq + 1) + 0.3 * np.sin(2 * np.pi * f * 2 * tq)) * np.exp(-tq / 9)
        x *= np.minimum(1, tt(dur) / 0.8)
        put_i = int(t0 * SR); pad[put_i:put_i + len(x)] += x[:NS - put_i] * 0.5
        continue
    dur = min(t1 - t0, 12.0) + 0.6
    p0 = pc(n)
    x = shepard([p0, (p0 + 4) % 12, (p0 + 7) % 12], dur)
    env = np.minimum(1, tt(dur) / 0.25) * np.minimum(1, np.maximum(0, (dur - tt(dur)) / 0.5))
    i0 = int(t0 * SR); m = min(len(x), NS - i0)
    pad[i0:i0 + m] += (x * env)[:m] * 0.07
pad = lp(pad, 3500)
# width without a comb: mid is the pad, side its 90°-shifted twin, so a phone's mono speaker still hears all of it
pad_side = np.imag(signal.hilbert(pad)) * 0.45
mus[0] += (pad + pad_side) * pad_gain * 0.913; mus[1] += (pad - pad_side) * pad_gain * 0.913
# coast and Moon: a thin high fifth, very quiet
thin = (np.sin(2 * np.pi * 1046.5 * T) + np.sin(2 * np.pi * 1568 * T) * 0.7) * 0.012
thin_env = np.interp(T, [69.6, 70.2, 76.5, 77.0], [0, 1, 1, 0], left=0, right=0)
mus[0] += thin * thin_env; mus[1] += thin * thin_env
# the fling: the held chord swells, then silence at the instant it lets go
# (pad_gain handles the swell; a soft high harmonic at the release)
put(mus, celesta(note(41, 6), 6.0, 0.5), 67.96, 0.25, 0.0)
# the orrery's music box: the circle of fifths in miniature, turning with the motor; it races when the Moon whirls
mb_t = 77.3
k2 = 0
while mb_t < 86.0:
    n = -k2 % 12
    put(mus, musicbox(note(n, 6)), mb_t, 0.18 if mb_t < 84.4 else 0.18 * np.exp(-(mb_t - 84.4) / 0.4), 0.15)
    rate = 2.2 + (7.0 * np.exp(-(mb_t - 83.25) * 0.9) if mb_t > 83.25 else 0)
    mb_t += 1 / rate; k2 += 1
# the title: the first note, the last note
for f, d, a in [(523.25, 0.0, 0.5), (392.0, 0.6, 0.3), (659.25, 1.2, 0.3), (523.25, 2.2, 0.5)]:
    put(mus, celesta(f, 4.5, 0.6), 114.4 + d, a * 0.5, 0.0)


# ── rooms and mix ──
def ir(rt60, pre=0.01, lp_end=2500, n_ch=2, early=None):
    n = int((rt60 * 1.2 + pre) * SR); t = np.arange(n) / SR
    out = np.zeros((n_ch, n))
    for c in range(n_ch):
        x = rng.standard_normal(n) * np.exp(-6.9 * t / rt60)
        # darker as it decays
        hi = hp(x, 3000) * np.exp(-t / (rt60 * 0.25))
        x = lp(x, lp_end) + hi * 0.3
        x[:int(pre * SR)] = 0
        if early:
            for dt, a in early:
                x[int(dt * SR)] += a * (1 if c == 0 else 0.8)
        out[c] = x / np.sqrt(np.sum(x ** 2))
    return out


def reverb(bus, h, wet):
    y = np.zeros_like(bus)
    for c in range(2):
        y[c] = signal.fftconvolve(bus[c], h[c])[:NS]
    return bus * (1 - wet * 0.3) + y * wet


room_ir = ir(0.55, 0.004, 3500, early=[(0.006, 0.5), (0.011, 0.35), (0.017, 0.25)])
out_ir = ir(1.4, 0.02, 2000)
hall_ir = ir(3.8, 0.03, 4000)
stems = {'in': reverb(sfx_in, room_ir, 0.35), 'out': reverb(sfx_out, out_ir, 0.25), 'dry': dry, 'mus': reverb(mus, hall_ir, 0.55)}


def ride(pts):
    """fader automation: [(t, dB)] breakpoints → gain per sample"""
    tp, db = zip(*pts)
    return 10 ** (np.interp(T, tp, db) / 20)


# the re-recording mixer's faders (dB), section by section
AUTO = {
    'in': [(0, 9), (4.9, 9), (5.0, 2), (13, 2), (14, 3), (20, 3), (76.9, 3), (77, 9), (84.4, 9), (96.3, 4), (99.5, 1), (108.6, 3), (120, 3)],
    'out': [(0, -9), (22.5, -9), (24, -10), (30, -8), (36, -7), (44, -6), (48, -3), (57, 0), (91.8, -1), (96.4, -1), (120, -1)],
    'dry': [(0, 0), (72, 2), (77, 2), (84, -1), (88, 0), (120, 0)],
    'mus': [(0, 0), (68, 0), (69.5, 4), (77, 6), (84.4, 6), (86, 2), (91.8, 2), (96.4, 1), (97, 0), (99.2, -8), (104, -6), (110, -1), (113.6, 2), (120, 2)],
}
for k in stems:
    stems[k] = stems[k] * ride(AUTO[k])
mix = stems['in'] + stems['out'] + stems['dry'] + stems['mus']
if len(sys.argv) > 3:
    # level report: dB RMS per half second for each stem (before the master)
    rep = {}
    for k, v in stems.items():
        m = v[0, :int(DUR * SR)]
        rep[k] = [float(20 * np.log10(np.sqrt(np.mean(m[i:i + SR // 2] ** 2)) + 1e-9)) for i in range(0, len(m), SR // 2)]
    json.dump(rep, open(sys.argv[3], 'w'))
# master: high-pass the rumble below 22 Hz; set the level by the loud passages (the valley), then a look-ahead
# peak limiter at −1 dBFS so a transient never pulls the whole film down
mix = np.stack([hp(mix[0], 22), hp(mix[1], 22)])
mix = mix[:, :int(DUR * SR)]
# level: the programme's integrated loudness (ITU-R BS.1770: K-weighted, gated) set to −15 LUFS, so the limiter
# only ever catches the odd transient instead of riding the loud passages
def _kw(y):
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], y, axis=1)
    return signal.lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=1)
_ms = (_kw(mix) ** 2).sum(axis=0)
_c = np.concatenate([[0.0], np.cumsum(_ms)]); _b = int(0.4 * SR)
_z = np.array([(_c[i + _b] - _c[i]) / _b for i in range(0, len(_ms) - _b, _b // 4)])
_l = -0.691 + 10 * np.log10(_z + 1e-20)
_z = _z[_l > -70]
_rel = -0.691 + 10 * np.log10(_z.mean()) - 10
_I = -0.691 + 10 * np.log10(_z[-0.691 + 10 * np.log10(_z) > _rel].mean())
mix *= 10 ** ((-15.0 - _I) / 20)
print('programme loudness %.1f LUFS -> -15.0' % _I)
ceil = 10 ** (-1 / 20)
pk = np.max(np.abs(mix), axis=0)
look = int(0.004 * SR)

# windowed max with look-ahead: the gain is already down when the peak arrives
from scipy.ndimage import maximum_filter1d
env = maximum_filter1d(pk, size=2 * look + 1, origin=0)
g = np.minimum(1.0, ceil / np.maximum(env, 1e-9))
# smooth: instant attack (the window already looks ahead), 120 ms release
rel = np.exp(-1 / (0.12 * SR))
gs = np.empty_like(g); cur = 1.0
for i in range(0, len(g), 64):                  # block-wise release (fast enough in Python)
    gm = g[i:i + 64].min()
    cur = gm if gm < cur else cur + (gm - cur) * (1 - rel ** 64)
    gs[i:i + 64] = min(cur, gm) if gm < cur else cur
mix *= gs
mix = np.clip(mix, -ceil, ceil)
print('limiter: max reduction %.1f dB, %.1f%% of samples reduced' % (-20 * np.log10(gs.min()), 100 * np.mean(gs < 0.999)))
if os.environ.get('LIMDUMP'):
    np.save(os.environ['LIMDUMP'], gs[::SR // 100])        # the limiter's gain at 100 Hz, for a mix report
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix.T * 32767).astype('<i2').tobytes())
print('wrote', OUT, f'{DUR:.1f} s')
