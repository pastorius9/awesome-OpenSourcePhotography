#!/usr/bin/env python3
"""Sound design for CHAIN REACTION.

Every sound is synthesized from the simulation: impacts are modal models of the materials involved (wood,
glass, steel, tin, copper, paper), rolling is speed-driven filtered noise shaped by the surface, and the
mechanisms (pulley, gears, gate, switch, bulb) follow their baked motion. Events are placed in film time
through the slow-motion map (slowed sounds drop in pitch and ring longer), panned and attenuated from the
camera, and mixed through a synthetic room and a long hall reverb. A little score frames the film: the
two first notes of Für Elise under the title, the machine's xylophone plays the opening phrase, and the
cadence that answers it closes the film.

    python3 tools/sound.py [cues=out/audio/cues.json] [out=out/audio/soundtrack.wav]
"""
import json
import re
import sys
import wave
from functools import lru_cache

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

SR = 48000
CUES = sys.argv[1] if len(sys.argv) > 1 else 'out/audio/cues.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'out/audio/soundtrack.wav'
rng = np.random.default_rng(20261209)

c = json.load(open(CUES))
DUR = c['duration']
NS = int(round(DUR * SR))
cam = np.array(c['cam'])  # F S speed shot px py pz rx ry rz ux uy uz fx fy fz focus tanV bulb dusk fade
FPSA = c['FPSA']
Fc = cam[:, 0]
INTRO = c['intro']
post_intro = Fc > INTRO
S_tab, F_tab = cam[post_intro, 1], Fc[post_intro]
marks = c['marks']
ASPECT = 1920 / 804


def film_at(s):
    return float(np.interp(s, S_tab, F_tab))


def sim_at(F):
    return np.interp(F, F_tab, S_tab, left=-1.0)


def cam_at(F):
    i = min(max(F * FPSA, 0.0), len(cam) - 1.001)
    i0 = int(i)
    w = i - i0
    return cam[i0] * (1 - w) + cam[i0 + 1] * w


def speed_at(F):
    return float(cam_at(F)[2])


def slowmo(F):
    """pitch factor and decay stretch for a sound at film time F (slowed sounds are lower and longer)"""
    s = speed_at(F)
    if s <= 0:
        return 1.0, 1.0
    s = min(max(s, 0.08), 2.0)
    return s ** 0.2, min(s, 1.0) ** -0.4


# ── tracks (sim time, 240 Hz) ─────────────────────────────────────────────────
HZ = c['HZ']
TR = {k: np.array(v) for k, v in c['tracks'].items()}


def track_pos(name, S):
    a = TR[name]
    k = np.clip(np.asarray(S) * HZ, 0, len(a) - 1.001)
    k0 = k.astype(int)
    w = (k - k0)[..., None]
    return a[k0, :3] * (1 - w) + a[k0 + 1, :3] * w


def track_speed(name):
    p = TR[name][:, :3]
    v = np.zeros(len(p))
    v[1:-1] = np.linalg.norm(p[2:] - p[:-2], axis=1) * HZ / 2
    return v


def track_angvel(name):
    q = TR[name][:, 3:7]
    d = np.abs(np.sum(q[1:] * q[:-1], axis=1)).clip(0, 1)
    w = 2 * np.arccos(d) * HZ
    return np.concatenate([w, w[-1:]])


# ── DSP helpers ───────────────────────────────────────────────────────────────
@lru_cache(maxsize=None)
def _sos(kind, f1, f2=None, order=2):
    nyq = SR / 2
    if kind == 'bp':
        return signal.butter(order, [max(f1, 10) / nyq, min(f2, nyq * 0.95) / nyq], 'bandpass', output='sos')
    return signal.butter(order, min(f1, nyq * 0.95) / nyq, kind, output='sos')


def bp(x, lo, hi, order=2):
    return signal.sosfilt(_sos('bp', round(lo, 1), round(hi, 1), order), x)


def lp(x, f, order=2):
    return signal.sosfilt(_sos('lowpass', round(f, 1), None, order), x)


def hp(x, f, order=2):
    return signal.sosfilt(_sos('highpass', round(f, 1), None, order), x)


def reson(x, f, q):
    """2nd-order resonator (peaking band-pass), unity gain at f"""
    b, a = signal.iirpeak(min(f, SR * 0.45) / (SR / 2), q)
    return signal.lfilter(b, a, x)


def modes(freqs, amps, taus, attack=0.00035, dur=None):
    freqs = np.asarray(freqs, float)
    amps = np.asarray(amps, float)
    taus = np.asarray(taus, float)
    if dur is None:
        dur = min(6.0, float(taus.max()) * 7.0)
    n = max(8, int(dur * SR))
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f, a, tau in zip(freqs, amps, taus):
        if f <= 20 or f >= SR * 0.46 or a == 0:
            continue
        out += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t)
    na = max(2, int(attack * SR))
    out[:na] *= np.sin(np.linspace(0, np.pi / 2, na)) ** 2
    return out


def burst(dur, lo, hi, shape=4.0):
    n = max(8, int(dur * SR))
    x = rng.standard_normal(n + 256)
    x = bp(x, lo, hi)[256:]
    env = np.exp(-np.arange(n) / (n / shape))
    na = max(2, n // 20)
    env[:na] *= np.linspace(0, 1, na)
    return x * env


def mix(*sigs):
    n = max(len(s) for s in sigs)
    out = np.zeros(n)
    for s in sigs:
        out[:len(s)] += s
    return out


# ── buses ─────────────────────────────────────────────────────────────────────
dry = np.zeros((2, NS))
room = np.zeros((2, NS))   # short room reverb send
hall = np.zeros((2, NS))   # long, dark reverb send (music, slow motion)


def spatial(pos, F):
    r = cam_at(F)
    p = np.asarray(pos, float) - r[4:7]
    x, y, z = p @ r[7:10], p @ r[10:13], p @ r[13:16]
    d = max(float(np.linalg.norm(p)), 1.0)
    tanV = r[17]
    tanH = tanV * ASPECT
    if z > 0.5:
        nx, ny = x / (z * tanH), y / (z * tanV)
    else:
        nx, ny = np.sign(x) * 1.6, 0.0
    on = z > 0.5 and abs(nx) < 1.1 and abs(ny) < 1.15
    pan = float(np.clip(nx, -1.5, 1.5) / 1.5 * 0.72)
    dref = max(float(r[16]), 6.0)
    g = float(np.clip((dref / d) ** 0.85, 0.12, 2.2))
    g *= float(np.clip((40.0 / dref) ** 0.12, 0.75, 1.25))     # close-ups a touch more present
    if not on:
        g *= 0.5
    wet = 0.10 + 0.22 * float(np.clip(np.log10(d / 8) / 1.4, 0, 1))
    return g, pan, on, wet


def place(sig, F, pos=None, gain=1.0, pan=0.0, wet=None, hall_send=0.0, dark_off=True):
    if F >= DUR or len(sig) == 0:
        return
    if pos is not None:
        g, pan, on, w = spatial(pos, F)
        if not on and dark_off:
            sig = lp(sig, 2200)
    else:
        g, w = 1.0, 0.14
    if wet is not None:
        w = wet
    s = speed_at(F)
    if 0 < s < 0.6:                     # slow motion: more air
        hall_send += 0.35 * (0.6 - s) / 0.6
    gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    i0 = int(round(F * SR))
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    i1 = min(NS, i0 + len(sig))
    if i1 <= i0:
        return
    x = sig[:i1 - i0] * (gain * g)
    dry[0, i0:i1] += x * gl
    dry[1, i0:i1] += x * gr
    room[0, i0:i1] += x * gl * w
    room[1, i0:i1] += x * gr * w
    if hall_send > 0:
        hall[0, i0:i1] += x * gl * hall_send
        hall[1, i0:i1] += x * gr * hall_send


# ── impact recipes ────────────────────────────────────────────────────────────
def jitter(n, amt):
    return rng.uniform(1 - amt, 1 + amt, n)


def norm(x, peak):
    """scale a waveform to a given peak level (each recipe sets its loudness explicitly)"""
    m = float(np.max(np.abs(x))) if len(x) else 0.0
    return x * (peak / m) if m > 0 else x


def domino_clack(scale, J, F, black=False):
    ps, ds = slowmo(F)
    a = float(np.clip((J / 112) ** 0.4, 0.12, 2.0))
    sc = scale ** 0.8
    f0 = rng.uniform(2350, 3050) * (1.08 if black else 1.0) / sc * ps
    ratios = np.array([1, 1.46, 2.07, 2.81, 3.66]) * jitter(5, 0.035)
    am = np.array([1, 0.75, 0.45, 0.28, 0.15]) * jitter(5, 0.35)
    tau = np.array([0.020, 0.014, 0.010, 0.007, 0.005]) * scale ** 0.6 * ds
    s = modes(f0 * ratios, am, tau)
    body = modes([rng.uniform(640, 880) / sc * ps, rng.uniform(1250, 1500) / sc * ps], [0.55, 0.3], [0.010 * scale ** 0.6 * ds, 0.007 * scale ** 0.6 * ds])
    tick = burst(0.0011 * min(scale, 2.5), 1800 / sc, 13000) * 0.5
    return norm(mix(s, body, tick), 0.2 * a)


def heavy_wood(J, size, F):
    """a large wooden block landing (the biggest growth domino)"""
    ps, ds = slowmo(F)
    a = float(np.clip((J / 8000) ** 0.3, 0.4, 1.2))
    low = modes(np.array([82, 131, 204]) * jitter(3, 0.05) * ps / size ** 0.3, [1.0, 0.55, 0.35], np.array([0.11, 0.07, 0.05]) * ds, attack=0.0015)
    mid = modes(np.array([410, 690, 1130, 1720]) * jitter(4, 0.05) * ps / size ** 0.4, [0.7, 0.5, 0.35, 0.2], np.array([0.045, 0.03, 0.02, 0.012]) * ds)
    slap = burst(0.008 * ds, 250, 5000) * 0.6
    return norm(mix(low, mid, slap), 0.5 * a)


def book_hit(J, F, heavy=1.0):
    ps, ds = slowmo(F)
    a = float(np.clip((J / 3000) ** 0.4, 0.3, 1.3))
    low = modes(np.array([96, 151]) * jitter(2, 0.06) * ps, [1.0, 0.6], np.array([0.06, 0.04]) * ds, attack=0.002)
    mid = modes(np.array([290, 470, 820]) * jitter(3, 0.06) * ps, [0.6, 0.45, 0.25], np.array([0.03, 0.02, 0.012]) * ds)
    paper = lp(burst(0.012 * ds, 200, 6000), 3500) * 0.6
    crack = modes(np.array([2300, 3400]) * jitter(2, 0.05) * ps, [0.15, 0.08], np.array([0.006, 0.004]) * ds)
    return norm(mix(low * heavy, mid, paper, crack), 0.42 * a)


def steel_on_book(J, F):
    ps, ds = slowmo(F)
    ring = modes(np.array([5300, 8100, 11200]) * ps, [0.35, 0.25, 0.12], np.array([0.03, 0.02, 0.012]) * ds)
    return mix(book_hit(J, F, 1.2), norm(ring, 0.06))


def steel_on_table(J, F):
    ps, ds = slowmo(F)
    a = float(np.clip((J / 4000) ** 0.4, 0.3, 1.3))
    thunk = modes(np.array([180, 290, 760, 1150]) * jitter(4, 0.05) * ps, [1.0, 0.7, 0.4, 0.25], np.array([0.05, 0.035, 0.02, 0.012]) * ds, attack=0.0008)
    ring = modes(np.array([5300, 8100, 11200]) * ps, [0.3, 0.2, 0.1], np.array([0.04, 0.025, 0.015]) * ds)
    return norm(mix(thunk, ring * 0.5, burst(0.002, 1500, 12000) * 0.3), 0.35 * a)


def marble_on(J, F, surface):
    """glass marble striking wood: a short glassy tick over the struck part's resonance"""
    ps, ds = slowmo(F)
    a = float(np.clip((J / 350) ** 0.45, 0.15, 1.6))
    glass = modes(np.array([5100, 8300, 12100]) * jitter(3, 0.04) * ps, [0.45, 0.3, 0.15], np.array([0.006, 0.004, 0.0025]) * ds)
    if surface == 'peg':
        wood = modes(np.array([1850, 2900, 4300]) * jitter(3, 0.06) * ps, [0.8, 0.45, 0.2], np.array([0.014, 0.009, 0.006]) * ds)
    elif surface == 'domino':
        wood = modes(np.array([700, 1300, 2100]) * jitter(3, 0.05) * ps, [1.0, 0.6, 0.3], np.array([0.03, 0.02, 0.012]) * ds)
    else:  # ramp / board / landing: a longer wooden channel
        wood = modes(np.array([520, 940, 1580, 2450]) * jitter(4, 0.06) * ps, [0.9, 0.6, 0.35, 0.2], np.array([0.035, 0.022, 0.014, 0.009]) * ds)
    return norm(mix(glass, wood, burst(0.0009, 2500, 14000) * 0.3), 0.17 * a)


def tin_cup(v, F, dull=False):
    ps, ds = slowmo(F)
    a = float(np.clip((v / 60) ** 0.6, 0.1, 1.5))
    f = np.array([760, 1730, 2980, 4420, 6150]) * jitter(5, 0.02) * ps
    tau = np.array([0.38, 0.26, 0.18, 0.12, 0.08]) * ds * (0.25 if dull else 1.0)
    s = modes(f, [1.0, 0.75, 0.5, 0.32, 0.2], tau)
    knock = modes(np.array([240, 410]) * ps, [0.5, 0.3], np.array([0.03, 0.02]) * ds) if dull else np.zeros(1)
    return norm(mix(s * (0.5 if dull else 1.0), knock, burst(0.0012, 2000, 14000) * 0.25), (0.16 if dull else 0.14) * a)


def copper_clank(v, F):
    ps, ds = slowmo(F)
    a = float(np.clip((v / 70) ** 0.6, 0.2, 1.4))
    s = modes(np.array([1130, 2480, 4090, 5950]) * jitter(4, 0.02) * ps, [1.0, 0.7, 0.45, 0.25], np.array([0.22, 0.15, 0.09, 0.06]) * ds)
    glass = modes(np.array([5100, 8300]) * ps, [0.3, 0.2], np.array([0.006, 0.004]) * ds)
    return norm(mix(s, glass, burst(0.001, 2000, 12000) * 0.3), 0.2 * a)


def steel_click(dv, F):
    ps, ds = slowmo(F)
    a = float(np.clip(dv / 40, 0.3, 1.2))
    ring = modes(np.array([5150, 7880, 10350, 13800]) * jitter(4, 0.015) * ps, [0.8, 1.0, 0.6, 0.3], np.array([0.06, 0.04, 0.025, 0.014]) * ds)
    knock = modes([1380 * ps, 2600 * ps], [0.35, 0.2], [0.006 * ds, 0.004 * ds])
    return norm(mix(ring, knock, burst(0.0006, 2500, 16000) * 0.9), 0.36 * a)


def brass_tink(J, F):
    ps, ds = slowmo(F)
    a = float(np.clip((J / 10) ** 0.5, 0.3, 1.3))
    return norm(mix(modes(np.array([2950, 5300, 7900]) * ps, [0.6, 0.4, 0.2], np.array([0.07, 0.045, 0.025]) * ds), burst(0.0008, 2000, 12000) * 0.2), 0.08 * a)


def glock(freq, v=37, soft=1.0):
    """the machine's toy metallophone: free-free bar partials, struck by a steel ball"""
    a = float(np.clip(v / 37, 0.5, 1.4))
    f = np.array([1, 1.0016, 2.756, 5.404, 8.933]) * freq
    tau = np.array([1.25, 1.1, 0.42, 0.16, 0.07]) * (660 / freq) ** 0.3
    s = modes(f, [0.75, 0.25, 0.32, 0.12, 0.05], tau, attack=0.0002)
    strike = hp(burst(0.0015, 3000, 15000), 2500) * 0.15
    return norm(mix(s, strike), 0.09 * a * soft)


def celesta(freq, vel=1.0, bass=False):
    """the score's instrument: a soft celesta (high) / warm felt tone (low)"""
    if bass:
        f = np.array([1, 2, 3, 4.01]) * freq
        s = modes(f, [1.0, 0.28, 0.08, 0.03], [3.2, 1.6, 0.8, 0.4], attack=0.006, dur=7)
        s += modes([freq * 1.003], [0.35], [2.8], attack=0.006, dur=7)
    else:
        f = np.array([1, 2, 3, 4.2, 1.0021]) * freq
        s = modes(f, [1.0, 0.1, 0.035, 0.04, 0.3], np.array([2.4, 0.9, 0.45, 0.12, 2.0]) * (880 / freq) ** 0.25, attack=0.0015, dur=7)
        s = mix(s, lp(burst(0.002, 1500, 9000), 6000) * 0.05)
    return norm(s, vel)


def switch_snap(F):
    ps, ds = slowmo(F)
    snap = modes(np.array([1820, 3080, 4570, 7150]) * ps, [1.0, 0.85, 0.5, 0.3], np.array([0.032, 0.021, 0.013, 0.008]) * ds)
    body = modes(np.array([235, 520, 980]) * ps, [0.7, 0.4, 0.25], np.array([0.035, 0.022, 0.014]) * ds, attack=0.0008)
    return norm(mix(snap, body, burst(0.0016 * ds, 1200, 14000) * 1.0), 0.4)


# ── per-event placement ───────────────────────────────────────────────────────
meta = c['meta']
DOM_H = 4.8


def dscale(name):
    m = meta.get(name, {}).get('meta', {})
    return float(m.get('h', DOM_H)) / DOM_H


def base(name):
    return re.sub(r'\d+$', '', name or '')


line_scales = {}
for nm, v in meta.items():
    if v['kind'] == 'line':
        line_scales[nm] = 1.0
# the first line dominoes are bigger
for i, s in enumerate([2.0, 1.6, 1.3]):
    line_scales[f'line{i}'] = s

events = c['events']
counts = {}
for e in events:
    t = e['t']
    if t < 0.03 or t > 40:
        continue
    F = film_at(t)
    pos = e.get('pos')
    typ = e['type']
    if typ == 'contact':
        J = e['J']
        if J <= 0.5:
            continue
        A, B = base(e['ai']), base(e['bi'])
        pair = {A, B}
        key = '-'.join(sorted(pair))
        counts[key] = counts.get(key, 0) + 1
        if pair <= {'growth', 'line', 'field', 'tail'}:
            names = [e['ai'], e['bi']]
            if A == 'growth' or B == 'growth':
                sc = max(dscale(n) for n in names)
                place(domino_clack(sc, J, F), F, pos, gain=1.0)
            elif 'line' in pair:
                sc = max(line_scales.get(n, 1.0) for n in names)
                # a slow crescendo along the run
                prog = float(np.clip((t - marks['line_hit']) / (marks['field_hit'] - marks['line_hit']), 0, 1))
                g = rng.uniform(0.85, 1.3) * (0.8 + 0.35 * prog)
                place(domino_clack(sc, J, F), F, pos, gain=g)
                # the struck domino settles onto its neighbour a moment later
                F2 = film_at(t + rng.uniform(0.045, 0.075))
                place(domino_clack(sc, J * 0.12, F2), F2, pos, gain=g * 0.6)
            else:
                place(domino_clack(1.0, J, F, black=True), F, pos, gain=rng.uniform(0.3, 0.48))
        elif 'marble' in pair:
            other = (pair - {'marble'}).pop() if len(pair) > 1 else 'ramp'
            surf = 'peg' if other == 'peg' else ('domino' if other == 'growth' else 'ramp')
            place(marble_on(J, F, surf), F, pos, gain=1.0)
            if other == 'growth':
                place(domino_clack(dscale(e['ai'] if A == 'growth' else e['bi']), J * 0.5, F), F, pos, gain=0.9)
        elif pair == {'landing', 'growth'}:
            place(heavy_wood(J, 3.9, F), F, pos, gain=1.0, hall_send=0.25)
        elif pair == {'pendulum', 'growth'}:
            place(brass_tink(J, F), F, pos)
            place(domino_clack(dscale('growth0'), J * 3, F), F, pos, gain=0.8)
        elif 'newton' in pair and 'book' in pair:
            place(steel_on_book(J, F), F, pos, hall_send=0.2)
        elif pair == {'book'}:
            place(book_hit(J, F), F, pos, hall_send=0.15)
        elif pair == {'table', 'newton'}:
            place(steel_on_table(J, F), F, pos)
        elif pair == {'line', 'book'}:
            place(book_hit(J * 0.6, F, 0.6), F, pos)
            place(domino_clack(2.0, J * 0.2, F), F, pos)
        elif 'table' in pair:
            other = (pair - {'table'}).pop()
            sc = 1.0
            nm = e['bi'] if A == 'table' else e['ai']
            if other == 'line':
                sc = line_scales.get(nm, 1.0)
            place(domino_clack(sc * 1.2, J * 0.35, F, black=(other != 'line')), F, pos, gain=0.9)
            place(norm(modes(np.array([170, 260]) * slowmo(F)[0], [0.4, 0.25], [0.03, 0.02]), 0.06 * float(np.clip((J / 300) ** 0.4, 0.2, 1.5))), F, pos)
        elif 'lever' in pair:
            ps, ds = slowmo(F)
            place(mix(domino_clack(1.0, J * 0.5, F, black=True), norm(modes(np.array([2100, 3900]) * ps, [0.3, 0.2], [0.02 * ds, 0.012 * ds]), 0.05)), F, pos)
        elif 'switchbase' in pair:
            place(domino_clack(1.0, J * 0.6, F, black=True), F, pos)
            place(norm(modes(np.array([260, 610]) * slowmo(F)[0], [0.5, 0.3], [0.03, 0.02]), 0.08), F, pos)
        else:
            place(domino_clack(1.0, J, F), F, pos, gain=0.6)
    elif typ == 'impact':
        if e['b'] == 'chute':
            place(copper_clank(e['v'], F), F, pos)
        elif e['b'] == 'bucket':
            place(tin_cup(e['v'], F), F, pos)
            place(marble_on(e['v'] * 4, F, 'peg') * 0.2, F, pos)
        elif e['a'] == 'bucket':
            place(tin_cup(e['v'] * 2.2, F, dull=True), F, pos)
            place(heavy_wood(e['v'] * 120, 1.0, F) * 0.3, F, pos)
    elif typ == 'click':
        # the five balls click as one: the strike, with the inner impacts a hair behind and much softer
        k = ['steel', 'newton1', 'newton2', 'newton3', 'newton4'].index(e['a'])
        place(steel_click(e['dv'], F), F + k * 0.0004, pos, gain=1.0 if k == 0 else 0.12, hall_send=0.25)
    elif typ == 'note':
        place(glock(e['freq'], e['v']), F, pos, gain=1.0, wet=0.2, hall_send=0.12)
    elif typ == 'switch':
        place(switch_snap(F), F, pos, gain=1.0, hall_send=0.3)
print('contacts placed by pair:', counts)

# ── continuous sounds: rolling, mechanisms ───────────────────────────────────
BLOCK = 480  # 10 ms control blocks
nb = NS // BLOCK + 1
Fb = (np.arange(nb) + 0.5) * BLOCK / SR
Sb = sim_at(Fb)
spb = np.array([speed_at(f) for f in Fb])


def upsample(ctrl):
    """10 ms control values → per-sample (linear)"""
    return np.interp(np.arange(NS), (np.arange(nb) + 0.5) * BLOCK, ctrl)


def spatial_track(name, active):
    """gain/pan per control block for a moving object"""
    g = np.zeros(nb)
    pan = np.zeros(nb)
    on = np.ones(nb, bool)
    P = track_pos(name, np.maximum(Sb, 0))
    for k in np.nonzero(active)[0]:
        g[k], pan[k], on[k], _ = spatial(P[k], Fb[k])
    return g, pan, on


def place_stream(x, g, pan, on=None, wet=0.12, hall_send=0.0):
    """mix a full-length mono stream with per-block gain and pan"""
    gs, ps_ = upsample(g), upsample(pan)
    if on is not None:
        dark = upsample((~on).astype(float))
        x = x * (1 - dark) + lp(x, 2200) * dark
    y = x * gs
    gl, gr = np.cos((ps_ + 1) * np.pi / 4), np.sin((ps_ + 1) * np.pi / 4)
    dry[0] += y * gl
    dry[1] += y * gr
    room[0] += y * gl * wet
    room[1] += y * gr * wet
    if hall_send:
        hall[0] += y * gl * hall_send
        hall[1] += y * gr * hall_send


def noise(n=NS):
    return rng.standard_normal(n)


# rolling surfaces from the simulation (60 Hz samples: t, object, speed, surface)
R = np.array(c['rolls'])
OBJ = {0: 'marble', 1: 'steel', 6: 'newton5'}


def roll_mask(obj, surfaces):
    m = (R[:, 1] == obj) & np.isin(R[:, 3], surfaces)
    t = R[m, 0]
    act = np.zeros(nb, bool)
    if len(t) == 0:
        return act
    # a block rolls if a roll sample lies within 1/40 s of its sim time
    idx = np.searchsorted(t, Sb)
    for k in range(nb):
        j = idx[k]
        d = min(abs(t[j] - Sb[k]) if j < len(t) else 9, abs(t[j - 1] - Sb[k]) if j > 0 else 9)
        act[k] = d < 1 / 40
    return act


def smooth_ctrl(x, n=5):
    return uniform_filter1d(x.astype(float), n)


# marble speed and contact (not airborne) from its path
mp = TR['marble'][:, :3]
mv = np.zeros_like(mp)
mv[1:-1] = (mp[2:] - mp[:-2]) * HZ / 2
ma = np.zeros_like(mp)
ma[1:-1] = (mv[2:] - mv[:-2]) * HZ / 2
free = np.linalg.norm(ma + np.array([0, 981.0, 0]), axis=1) < 220
free = uniform_filter1d(free.astype(float), 9) > 0.6
m_speed = np.linalg.norm(mv, axis=1)


def at_sim(arr):
    return np.interp(np.maximum(Sb, 0), np.arange(len(arr)) / HZ, arr)


mspd = at_sim(m_speed)
mfree = at_sim(free.astype(float)) > 0.5


def rolling_layer(speed, active, bands, gains_fn, rough=0.3, seed_noise=None):
    """filtered-noise rolling sound. bands: [(lo, hi)], gains_fn(v, ps) → list of per-band gain arrays"""
    ps = np.array([slowmo(f)[0] for f in Fb])
    gl = gains_fn(speed, ps)
    out = np.zeros(NS)
    base_n = noise() if seed_noise is None else seed_noise
    for (lo, hi), g in zip(bands, gl):
        layer = bp(base_n, lo, hi)
        layer /= np.std(layer) + 1e-12          # gains are band RMS levels
        out += layer * upsample(smooth_ctrl(g * active))
    if rough:
        am = 1 + rough * lp(noise(), 35) * 3
        out *= np.clip(am, 0.2, 2.0)
    return out


# 1) marble on the wooden ramps / landing / plinko board
act = roll_mask(0, [0]) & ~mfree & (mspd > 2)
v = np.where(act, mspd, 0)
wood_roll = rolling_layer(v, act, [(70, 260), (260, 900), (900, 3200)],
                          lambda v, ps: [0.019 * (v / 60) ** 1.0, 0.030 * (v / 60) ** 1.3, 0.016 * (v / 60) ** 1.8], rough=0.35)
# the hollow channel colours it
wood_roll = wood_roll + 0.6 * reson(wood_roll, 430, 6) + 0.4 * reson(wood_roll, 980, 8)
g, pan, on = spatial_track('marble', act)
place_stream(wood_roll, g, pan, on, wet=0.14)

# 2) marble in the copper funnel: the whirr. Modulated by the marble's azimuth around the axis.
act = roll_mask(0, [2]) & (mspd > 2)
P = track_pos('marble', np.maximum(Sb, 0))
FU = np.array([P[act][:, 0].mean() if act.any() else 0, 0, P[act][:, 2].mean() if act.any() else 0])
az = np.arctan2(P[:, 2] - FU[2], P[:, 0] - FU[0])
v = np.where(act, mspd, 0)
fun = rolling_layer(v, act, [(90, 350), (350, 1400), (1400, 5200)],
                    lambda v, ps: [0.02 * (v / 50) ** 1.0, 0.04 * (v / 50) ** 1.4, 0.02 * (v / 50) ** 1.9], rough=0.18)
bowl = sum(reson(fun, f, q) * a for f, q, a in [(415, 45, 0.9), (1010, 55, 0.7), (1760, 60, 0.5), (2690, 70, 0.35), (3870, 80, 0.2)])
wob = upsample(np.where(act, 1 + 0.35 * np.sin(np.unwrap(az) * 2 + 0.6), 1))
fun = (fun * 0.7 + bowl * 0.8) * wob
g, pan, on = spatial_track('marble', act)
place_stream(fun, g, pan, on, wet=0.16)

# 3) marble in the chutes (copper channel)
act = roll_mask(0, [1]) & ~mfree & (mspd > 2)
v = np.where(act, mspd, 0)
ch = rolling_layer(v, act, [(120, 500), (500, 2200), (2200, 7000)],
                   lambda v, ps: [0.016 * (v / 50), 0.03 * (v / 50) ** 1.4, 0.014 * (v / 50) ** 1.9], rough=0.2)
ch = ch + sum(reson(ch, f, 50) * a for f, a in [(1130, 0.6), (2480, 0.4), (4090, 0.25)])
g, pan, on = spatial_track('marble', act)
place_stream(ch, g, pan, on, wet=0.14)

# 4) steel balls on the wire track and helix: bright rolling hiss with ringing rails and ticks at the posts
rail_modes = [(1310, 40, 0.5), (2240, 50, 0.45), (3710, 60, 0.35), (5930, 70, 0.25), (8820, 80, 0.15)]
for obj, name, surfs, spacing in [(1, 'steel', [3], 9.0), (6, 'newton5', [3, 4, 5], 5.65)]:
    act = roll_mask(obj, surfs)
    sp = track_speed(name)
    vs = np.where(act, at_sim(sp), 0)
    act &= vs > 2
    st = rolling_layer(vs, act, [(150, 600), (600, 2500), (2500, 9000)],
                       lambda v, ps: [0.007 * (v / 60), 0.015 * (v / 60) ** 1.15, 0.013 * (v / 60) ** 1.4], rough=0.15)
    st = st * 0.6 + sum(reson(st, f, q) * a for f, q, a in rail_modes)
    # ticks where the ball crosses a post/spoke
    dist = np.cumsum(vs * np.diff(np.concatenate([[0], Sb])).clip(0))
    ticks = np.nonzero(np.diff(np.floor(dist / spacing)) > 0)[0]
    tick_sig = np.zeros(NS)
    for k in ticks:
        if not act[k]:
            continue
        i0 = int(Fb[k] * SR)
        tk = modes(np.array([3100, 5200, 7600]) * jitter(3, 0.05) * slowmo(Fb[k])[0], [0.5, 0.35, 0.2], [0.012, 0.008, 0.005]) * 0.05 * (vs[k] / 60) ** 0.8
        tick_sig[i0:i0 + len(tk)] += tk[:NS - i0]
    g, pan, on = spatial_track(name, act)
    place_stream(st + tick_sig, g, pan, on, wet=0.13)

# 5) the pulley, rope and gears while the bucket sinks; the gate sliding up its guides
w_p = track_angvel('pulley')
wp = at_sim(w_p)
act = wp > 0.05
mesh_rate = wp * 36 / (2 * np.pi)        # teeth per second (every mesh in the train shares it)
gear_sig = np.zeros(NS)
phase = np.cumsum(mesh_rate * BLOCK / SR)
for k in np.nonzero(np.diff(np.floor(phase)) > 0)[0]:
    for d_ in (0.0, 0.37):               # the two meshes, offset
        i0 = int((Fb[k] + d_ / max(mesh_rate[k], 1)) * SR)
        if i0 >= NS:
            continue
        tk = modes(np.array([3300, 5600, 8100]) * jitter(3, 0.06), [0.5, 0.35, 0.18], [0.006, 0.004, 0.003]) * 0.05 * min(1.0, (wp[k] / 1.5) ** 0.6)
        gear_sig[i0:i0 + len(tk)] += tk[:NS - i0]
# creak: stick-slip pulses of the rope over the wheel
creak = np.zeros(NS)
cr_phase = np.cumsum((60 + 220 * np.clip(wp, 0, 3)) * BLOCK / SR * rng.uniform(0.8, 1.2, nb))
for k in np.nonzero(np.diff(np.floor(cr_phase)) > 0)[0]:
    if not act[k]:
        continue
    i0 = int(Fb[k] * SR + rng.integers(0, BLOCK))
    tk = modes([rng.uniform(640, 760), rng.uniform(1500, 1750)], [0.5, 0.3], [0.006, 0.004]) * 0.012 * min(1.0, wp[k] / 2)
    creak[i0:i0 + len(tk)] += tk[:NS - i0]
g, pan, on = spatial_track('pulley', act)
place_stream(gear_sig + creak, g, pan, on, wet=0.12)
# gate scrape
gy = TR['gate'][:, 1]
gv = np.zeros_like(gy)
gv[1:-1] = np.abs(gy[2:] - gy[:-2]) * HZ / 2
gvb = at_sim(gv)
act = gvb > 0.3
scr = rolling_layer(gvb, act, [(300, 1200), (1200, 4000)], lambda v, ps: [0.016 * np.clip(v / 6, 0, 1.5), 0.008 * np.clip(v / 6, 0, 1.5)], rough=0.6)
g, pan, on = spatial_track('gate', act)
place_stream(scr, g, pan, on, wet=0.12)

# 6) air: falling big pieces and the flying steel ball (slow motion makes these broad and low)
for name, rad in [('growth7', 18.6), ('book0', 17.0)]:
    wv = at_sim(track_angvel(name)) * rad
    act = wv > 40
    wh = rolling_layer(wv, act, [(80, 400), (400, 1500)], lambda v, ps: [0.016 * np.clip(v / 300, 0, 1.5) ** 1.5, 0.008 * np.clip(v / 300, 0, 1.5) ** 2], rough=0.1)
    g, pan, on = spatial_track(name, act)
    place_stream(wh, g, pan, on, wet=0.2, hall_send=0.2)
# the jump: the ball flies off the kicker in deep slow motion
t0, t1 = marks['launch'], marks['book_hit']
act = (Sb > t0) & (Sb < t1 + 0.02)
fly = rolling_layer(np.where(act, 1.0, 0), act, [(60, 300), (300, 1100)], lambda v, ps: [0.018 * v, 0.007 * v], rough=0.05)
g, pan, on = spatial_track('newton5', act)
place_stream(fly, g, pan, on, wet=0.25, hall_send=0.4)

# ── slow-motion bed: a low swell under the deepest slow-motion moments ─────────
slow = np.clip((0.42 - spb) / 0.3, 0, 1) * (Fb > INTRO + 0.5)
slow = uniform_filter1d(slow, 120)       # ~1.2 s attack/release
t = np.arange(NS) / SR
drone = (np.sin(2 * np.pi * 55 * t) + 0.45 * np.sin(2 * np.pi * 110.3 * t) + 0.2 * np.sin(2 * np.pi * 164.8 * t)) * 0.5
drone += lp(noise(), 180) * 2.2
drone = drone * upsample(slow) * 0.036
dry[0] += drone * 0.9
dry[1] += drone * 0.9
hall[0] += drone * 0.5
hall[1] += drone * 0.5

# ── camera whoosh: a soft rush of air on fast camera moves ────────────────────
cp = cam[:, 4:7]
cv = np.zeros(len(cam))
cv[1:-1] = np.linalg.norm(cp[2:] - cp[:-2], axis=1) * FPSA / 2
sh = cam[:, 3]
cut = np.zeros(len(cam), bool)
cut[1:] = sh[1:] != sh[:-1]
cut = maximum_filter1d(cut.astype(float), 5) > 0
cv[cut] = 0
cvb = np.interp(Fb, Fc, cv)
wg = np.clip((cvb - 45) / 160, 0, 1.2) ** 1.5
wg = uniform_filter1d(wg, 20)
nL, nR = noise(), noise()
for ch_, nn in ((0, nL), (1, nR)):
    w_ = bp(nn, 120, 900) * 0.8 + bp(nn, 900, 3000) * 0.25
    dry[ch_] += w_ * upsample(wg) * 0.05

# ── the bulb ──────────────────────────────────────────────────────────────────
F_on = film_at(marks['switch_on'])
bulb = np.interp(Fb, Fc, cam[:, 18])
bulb_pos = np.array([4.0, 44.0, 16.0])
# filament ping as it heats, crackle on the flicker dips
place(modes([3820, 6150, 9230], [0.4, 0.3, 0.15], [0.09, 0.06, 0.035]) * 0.18, F_on + 0.05, bulb_pos, hall_send=0.3)
db = np.diff(bulb, prepend=0)
for k in np.nonzero((db < -0.004) & (Fb > F_on))[0][::3]:
    place(burst(0.004, 2500, 9000) * 0.03 * min(1, -db[k] * 30), Fb[k], bulb_pos)
# a warm hum (tuned to A) that lives as long as the light
hum = sum(a * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f, a in [(110, 1.0), (220, 0.5), (330, 0.28), (440, 0.15), (550, 0.08)])
hum = lp(hum, 1200) * upsample(uniform_filter1d(bulb, 8)) * 0.006
dry[0] += hum
dry[1] += hum
room[0] += hum * 0.3
room[1] += hum * 0.3
# the light blooms: a slow, low swell into the finale
bloom = np.clip((Fb - F_on) / 2.5, 0, 1) * np.clip(1 - (Fb - F_on - 3.0) / 4.0, 0, 1)
bloom = uniform_filter1d(bloom, 50)
sw = (np.sin(2 * np.pi * 55 * t) * 0.8 + np.sin(2 * np.pi * 82.4 * t) * 0.35 + lp(noise(), 300) * 1.2) * upsample(bloom) * 0.02
hall[0] += sw
hall[1] += sw
dry[0] += sw * 0.5
dry[1] += sw * 0.5

# ── score: the title teaser and the closing cadence ──────────────────────────
def note(name):
    names = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
    m = re.match(r'([A-G]#?)(\d)', name)
    k = names[m.group(1)] + 12 * (int(m.group(2)) + 1)
    return 440.0 * 2 ** ((k - 69) / 12)


def play(name, F, vel, pan=0.0, bass=False):
    s = celesta(note(name), vel, bass)
    place(s, F, None, gain=1.0, pan=pan, wet=0.05, hall_send=0.35 if bass else 0.55)


# title: "E – D#", left hanging
play('E5', 1.35, 0.055, 0.1)
play('D#5', 2.25, 0.047, 0.05)
# closing cadence (Für Elise bars 6–8, an octave up), slow and tender, answering the machine
q = 0.46
t0 = film_at(marks['switch_on']) + 1.9
tp_ = lambda p: t0 + p * q * (1 + 0.02 * p)           # sixteenths, easing into a ritardando
rh = [('A5', 0), ('C5', 3), ('E5', 4), ('A5', 5), ('B5', 6), ('E5', 9), ('C6', 10), ('B5', 11), ('A5', 12.4)]
lh = [('A2', 0), ('E3', 1), ('A3', 2), ('E2', 6), ('E3', 7), ('G#3', 8), ('A2', 12.4), ('E3', 13.6), ('A3', 14.8)]
for nm, p in rh:
    play(nm, tp_(p), 0.08 if p == 12.4 else 0.065, -0.12 + 0.015 * p)
for nm, p in lh:
    play(nm, tp_(p), 0.024, 0.18, bass=True)

# ── ambience: room tone, the garden through the window, crickets at dusk ──────
dusk = np.interp(Fb, Fc, cam[:, 19])
rt = lp(np.cumsum(noise()) * 0.002, 300)
rt = hp(rt, 25)
rt = rt / (np.std(rt) + 1e-9) * 0.0016
air = hp(lp(noise(), 6000), 2000) * 0.0003
for ch_ in (0, 1):
    dry[ch_] += np.roll(rt, ch_ * 3000) + np.roll(air, ch_ * 1500)


def bird_call(kind):
    if kind == 0:     # a few descending whistles
        n = rng.integers(3, 6)
        parts = []
        f0 = rng.uniform(4200, 5300)
        for _ in range(n):
            T = rng.uniform(0.08, 0.12)
            tt = np.arange(int(T * SR)) / SR
            f = f0 * (1 - 0.22 * tt / T)
            parts.append(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / T) ** 2)
            parts.append(np.zeros(int(rng.uniform(0.05, 0.09) * SR)))
        return np.concatenate(parts)
    if kind == 1:     # a warbling trill
        T = rng.uniform(0.45, 0.8)
        tt = np.arange(int(T * SR)) / SR
        f = rng.uniform(3000, 3700) + rng.uniform(350, 650) * np.sin(2 * np.pi * rng.uniform(18, 28) * tt)
        env = np.sin(np.pi * tt / T) ** 0.7 * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * tt))
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * env
    if kind == 2:     # "tee-yoo"
        a = rng.uniform(3500, 3900)
        T1, T2 = 0.14, 0.24
        t1 = np.arange(int(T1 * SR)) / SR
        t2 = np.arange(int(T2 * SR)) / SR
        s1 = np.sin(2 * np.pi * np.cumsum(a + 300 * t1 / T1) / SR) * np.sin(np.pi * t1 / T1) ** 2
        s2 = np.sin(2 * np.pi * np.cumsum(a * 0.74 - 300 * t2 / T2) / SR) * np.sin(np.pi * t2 / T2) ** 1.5
        return np.concatenate([s1, np.zeros(int(0.05 * SR)), s2])
    n = rng.integers(2, 6)    # quick upward chirps
    parts = []
    for _ in range(n):
        T = 0.04
        tt = np.arange(int(T * SR)) / SR
        f = 2600 + 2000 * tt / T
        parts.append(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / T) ** 2)
        parts.append(np.zeros(int(rng.uniform(0.05, 0.08) * SR)))
    return np.concatenate(parts)


Fb_d = lambda F: float(np.interp(F, Fb, dusk))
F = 0.6
while F < DUR - 3:
    level = 1 - Fb_d(F)
    if level > 0.08 and rng.random() < level:
        s = bird_call(int(rng.integers(0, 4)))
        s = lp(s + 0.08 * s ** 2, 7000) * rng.uniform(0.006, 0.013) * level
        place(s, F, None, pan=float(rng.uniform(-0.85, 0.35)), wet=0.45, hall_send=0.05)
    F += rng.uniform(0.9, 2.6)

# crickets as the light goes
cr = np.zeros((2, NS))
for k in range(4):
    fc = rng.uniform(4300, 5100)
    rate = rng.uniform(28, 40)
    npulse = int(rng.integers(3, 5))
    period = rng.uniform(0.42, 0.75)
    car = np.sin(2 * np.pi * fc * t) + 0.18 * np.sin(2 * np.pi * 2 * fc * t)
    gate_ = np.zeros(NS)
    pulse = np.sin(np.pi * np.arange(int(0.016 * SR)) / int(0.016 * SR)) ** 2
    T = rng.uniform(0, period)
    while T < DUR:
        for j in range(npulse):
            i0 = int((T + j / rate) * SR)
            if i0 + len(pulse) < NS:
                gate_[i0:i0 + len(pulse)] += pulse
        T += period * rng.uniform(0.93, 1.07)
    pn = rng.uniform(-0.7, 0.7)
    sig = car * gate_ * 0.005 * rng.uniform(0.6, 1.0)
    cr[0] += sig * np.cos((pn + 1) * np.pi / 4)
    cr[1] += sig * np.sin((pn + 1) * np.pi / 4)
cr *= upsample(np.clip((dusk - 0.25) / 0.6, 0, 1))
dry += cr * 0.8
room += cr * 0.5

# ── reverbs ───────────────────────────────────────────────────────────────────
def make_ir(rt60s, length, predelay, early, seed):
    g = np.random.default_rng(seed)
    n = int(length * SR)
    tt = np.arange(n) / SR
    ir = np.zeros((2, n))
    for ch_ in range(2):
        x = g.standard_normal(n)
        out = np.zeros(n)
        for (lo, hi), r60 in rt60s:
            out += bp(x, lo, hi) * np.exp(-6.91 * tt / r60)
        out *= np.clip(tt / 0.012, 0, 1)
        ir[ch_] = out
    ir /= np.sqrt(np.sum(ir ** 2) / 2)
    pd = int(predelay * SR)
    ir = np.concatenate([np.zeros((2, pd)), ir], axis=1)
    for k in range(early):
        d = int(g.uniform(0.004, 0.035) * SR)
        a = g.uniform(0.15, 0.45) * g.choice([-1, 1])
        ir[g.integers(0, 2), d] += a
    return ir


room_ir = make_ir([((60, 250), 0.55), ((250, 1000), 0.5), ((1000, 4000), 0.42), ((4000, 12000), 0.28)], 1.4, 0.006, 10, 1)
hall_ir = make_ir([((40, 250), 3.6), ((250, 1000), 3.0), ((1000, 4000), 2.2), ((4000, 10000), 1.2)], 5.0, 0.02, 0, 2)
mixL = dry.copy()
for bus, ir, gain in ((room, room_ir, 0.55), (hall, hall_ir, 0.35)):
    for ch_ in range(2):
        mixL[ch_] += signal.fftconvolve(bus[ch_], ir[ch_])[:NS] * gain

# ── master: gentle tone, fades, loudness, limiter ─────────────────────────────
x = mixL
x = signal.sosfilt(_sos('highpass', 28.0, None, 2), x, axis=1)
fade = np.interp(np.arange(NS) / SR, Fc, cam[:, 20])
x *= np.clip(np.interp(np.arange(NS) / SR, [0, 0.4, 1.6], [0, 0.6, 1]), 0, 1)
x *= np.interp(np.arange(NS) / SR, [DUR - 2.6, DUR - 0.05], [1, 0])


def lufs(y):
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]
    z = signal.lfilter(b2, a2, signal.lfilter(b1, a1, y, axis=1), axis=1)
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    ms = np.array([np.mean(z[:, i:i + blk] ** 2, axis=1).sum() for i in range(0, z.shape[1] - blk, hop)])
    L = -0.691 + 10 * np.log10(ms + 1e-12)
    g1 = ms[L > -70]
    rel = -0.691 + 10 * np.log10(g1.mean()) - 10
    g2 = g1[(-0.691 + 10 * np.log10(g1 + 1e-12)) > rel]
    return -0.691 + 10 * np.log10(g2.mean())


target = -17.0
L0 = lufs(x)
x *= 10 ** ((target - L0) / 20)
# look-ahead limiter at -1.2 dBTP (4x oversampled peak estimate)
ceil_ = 10 ** (-1.2 / 20)
over = signal.resample_poly(x, 4, 1, axis=1)
pk = np.max(np.abs(over), axis=0).reshape(-1, 4).max(axis=1)[:NS]
need = np.minimum(1.0, ceil_ / np.maximum(pk, 1e-9))
la = int(0.003 * SR)
gr = -maximum_filter1d(-need, size=2 * la + 1)            # hold the lowest gain around each peak
gr = -maximum_filter1d(-gr, size=int(0.06 * SR))          # release hold
gr = uniform_filter1d(gr, int(0.004 * SR))
gr = np.minimum(gr, -maximum_filter1d(-need, size=2 * la + 1))
x *= gr
L1 = lufs(x)
tp = np.max(np.abs(signal.resample_poly(x, 4, 1, axis=1)))
print(f'loudness {L0:.1f} → {L1:.1f} LUFS, true peak {20 * np.log10(tp):.2f} dBTP, max gain reduction {20 * np.log10(gr.min()):.1f} dB')

pcm = np.clip(x.T, -1, 1)
pcm = (pcm * 32767).astype('<i2')
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('wrote', OUT, f'{NS / SR:.2f} s')
