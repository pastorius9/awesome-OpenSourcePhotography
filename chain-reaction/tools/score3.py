#!/usr/bin/env python3
"""The score of CHAIN REACTION II — ONE SMALL PUSH: one tune, and one more instrument for every place it goes.

The kitchen has a celesta (the tune, C – Am – F – G). The bowling alley adds a pizzicato bass, the diner a jazz kit
with brushes, mission control a synthesizer's arpeggio and a square-wave lead, the launch pad brass and timpani.
In space the rhythm section falls silent and strings take the tune, slow; on the Moon a theremin sings it. Coming
home everything plays at once — then a held breath while the sugar cube flies, and C major when it lands in the tea.
After that the celesta alone, as at the start.

Every section starts on a downbeat at its cut: each has its own tempo, so that a whole number of bars fills it.
This module only writes notes into a stereo buffer: render(F_end) → (2, n) float array at SR (see sound3.py).
"""
import numpy as np
from scipy import signal

SR = 48000
rng = np.random.default_rng(3141)


# ── small DSP kit ──
def tt(dur):
    return np.arange(max(1, int(dur * SR))) / SR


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


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def modal(partials, dur):
    t = tt(dur); y = np.zeros_like(t)
    for f, a, d in partials:
        if f < SR * 0.45:
            y += a * np.exp(-t / d) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28))
    return y


def noise(n):
    return rng.standard_normal(n)


def mf(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def saw(f, t, vib=None, ph0=None):
    fr = f * (vib if vib is not None else 1.0)
    ph = np.cumsum(np.broadcast_to(fr, t.shape)) / SR + (rng.uniform() if ph0 is None else ph0)
    # a gentle band limit: the naive saw, softened (the filters after it do the rest)
    return 2 * (ph % 1.0) - 1


# ── instruments (mono, peak ≈ 1 at a = 1) ──
def celesta(m, dur=2.5, a=1.0):
    f = mf(m)
    x = modal([(f, 0.6, dur * 0.42), (f * 2, 0.22, dur * 0.2), (f * 3.0, 0.07, dur * 0.1), (f * 4.2, 0.05, 0.12)], dur)
    t = tt(dur); x *= np.minimum(1, t / 0.002)
    return x * 0.9 * a


def glock(m, dur=2.0, a=1.0):
    f = mf(m)
    x = modal([(f, 0.6, 1.1), (f * 2.76, 0.28, 0.35), (f * 5.40, 0.12, 0.12), (f * 8.93, 0.05, 0.05)], dur)
    return x * np.minimum(1, tt(dur) / 0.001) * 0.8 * a


def harp(m, dur=2.2, a=1.0):
    f = mf(m)
    x = modal([(f, 0.6, 1.3), (f * 2, 0.25, 0.6), (f * 3, 0.1, 0.3), (f * 4, 0.05, 0.15)], dur)
    return x * np.minimum(1, tt(dur) / 0.004) * 0.8 * a


def pizz(m, dur=1.3, a=1.0):
    f = mf(m); t = tt(dur); y = np.zeros_like(t)
    for n in range(1, 10):
        amp = 1.0 / n ** 1.25
        d = 0.62 / (1 + 0.55 * (n - 1))
        y += amp * np.exp(-t / d) * np.sin(2 * np.pi * f * n * (1 + 0.0003 * n * n) * t + rng.uniform(0, 6.28))
    y *= np.minimum(1, t / 0.005)
    y += lp(noise(len(t)) * np.exp(-t / 0.01), 700) * 0.25      # the finger on the string
    return lp(y, 2400) * 0.55 * a


def kick(a=1.0):
    t = tt(0.45); f = 46 + 80 * np.exp(-t / 0.028)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.13)
    y += lp(noise(len(t)) * np.exp(-t / 0.004), 3000) * 0.15
    return y * 0.9 * a


def brush(a=1.0):
    t = tt(0.3)
    n = bp(noise(len(t)), 3800, 0.6) * np.exp(-t / 0.07)
    body = np.sin(2 * np.pi * 185 * t) * np.exp(-t / 0.045) * 0.3
    return (n * 0.35 + body) * a


def swish(dur, a=1.0):
    t = tt(dur)
    return bp(noise(len(t)), 5000, 0.5) * np.sin(np.pi * t / dur) ** 2 * 0.08 * a


def snare(a=1.0):
    t = tt(0.35)
    n = hp(noise(len(t)), 1800) * np.exp(-t / 0.09)
    body = np.sin(2 * np.pi * 200 * t) * np.exp(-t / 0.05) * 0.6
    return (n * 0.45 + body) * a


def ride(a=1.0):
    t = tt(1.8); y = np.zeros_like(t)
    for f, g, d in [(3070, 0.3, 1.0), (4290, 0.25, 0.8), (5810, 0.2, 0.55), (7330, 0.14, 0.4), (9050, 0.1, 0.3), (2310, 0.12, 0.9)]:
        y += g * np.exp(-t / d) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28))
    y += hp(noise(len(t)), 6500) * np.exp(-t / 0.2) * 0.3
    return y * np.minimum(1, t / 0.0008) * 0.5 * a


def hat(a=1.0, open_=False):
    t = tt(0.35 if open_ else 0.09)
    return hp(noise(len(t)), 7500) * np.exp(-t / (0.14 if open_ else 0.022)) * 0.45 * a


def crash(a=1.0, dur=3.5):
    t = tt(dur); y = np.zeros_like(t)
    for f, g in [(2950, 0.2), (3830, 0.2), (4710, 0.18), (5560, 0.16), (6980, 0.14), (8400, 0.12)]:
        y += g * np.exp(-t / (dur * 0.35)) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28))
    y += hp(noise(len(t)), 3500) * np.exp(-t / (dur * 0.25)) * 0.5
    return y * np.minimum(1, t / 0.001) * 0.45 * a


def cym_swell(dur, a=1.0):
    t = tt(dur)
    y = hp(noise(len(t)), 4000) * (t / dur) ** 2.5
    return y * 0.35 * a


def timp(m, a=1.0, dur=2.6):
    f = mf(m); t = tt(dur)
    fg = f * (1 + 0.02 * np.exp(-t / 0.05))
    y = np.zeros_like(t)
    for r, g, d in [(1.0, 0.8, 1.0), (1.5, 0.4, 0.6), (1.99, 0.3, 0.45), (2.44, 0.15, 0.35), (2.89, 0.1, 0.25)]:
        y += g * np.exp(-t / d) * np.sin(2 * np.pi * np.cumsum(fg * r) / SR + rng.uniform(0, 6.28))
    y += lp(noise(len(t)) * np.exp(-t / 0.012), 600) * 0.5
    return y * 0.7 * a


def roll(strike, dur, rate, a0, a1):
    """a drum roll: strikes at `rate` per second, swelling from a0 to a1"""
    out = np.zeros(int((dur + 2.5) * SR))
    for tk in np.arange(0, dur, 1 / rate):
        g = a0 + (a1 - a0) * (tk / dur) ** 1.5
        x = strike(g * (0.85 + 0.3 * rng.uniform()))
        i0 = int((tk + rng.uniform(-0.004, 0.004)) * SR); i0 = max(0, i0)
        n = min(len(x), len(out) - i0); out[i0:i0 + n] += x[:n]
    return out


def sq_pluck(m, dur=0.16, a=1.0, fc=2600):
    f = mf(m); t = tt(dur + 0.2)
    ph = (f * t + rng.uniform()) % 1.0
    y = np.where(ph < 0.42, 1.0, -1.0)
    env = np.minimum(1, t / 0.002) * np.exp(-t / (dur * 0.55))
    return lp(lp(y, fc, 2) * env, 6000) * 0.3 * a


def lead(m, dur, a=1.0):
    f = mf(m); t = tt(dur + 0.18)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.6 * t) * sstep(0.12, 0.4, t)
    y = 0.6 * saw(f, t, vib) + 0.4 * np.sign(np.sin(2 * np.pi * np.cumsum(f * vib) / SR))
    y = lp(y, 2600, 2)
    env = np.minimum(1, t / 0.012) * np.where(t < dur, 1.0, np.exp(-(t - dur) / 0.05))
    return y * env * 0.32 * a


def brass(m, dur, a=1.0):
    f = mf(m); t = tt(dur + 0.3)
    vib = 1 + 0.0035 * np.sin(2 * np.pi * 5.1 * t) * sstep(0.3, 0.7, t)
    x = (saw(f * 0.997, t, vib) + saw(f, t, vib) + saw(f * 1.004, t, vib)) / 3
    bright = np.minimum(1, t / 0.07) * (0.6 + 0.4 * np.exp(-t / 0.3)) * min(1.0, 0.55 + 0.45 * a)
    y = lp(x, 650) * (1 - bright) + lp(x, 3600) * bright
    env = np.minimum(1, t / 0.045) * np.where(t < dur, 1.0, np.exp(-(t - dur) / 0.09))
    return hp(y, 90) * env * 0.42 * a


def strings(m, dur, a=1.0, att=0.4, rel=0.9, trem=0.0):
    f = mf(m); t = tt(dur + rel); y = np.zeros_like(t)
    for d in (0.9935, 0.997, 1.0, 1.0028, 1.0062, 1.0012):
        vib = 1 + 0.0032 * np.sin(2 * np.pi * (5.0 + rng.uniform(-0.5, 0.5)) * t + rng.uniform(0, 6.28))
        y += saw(f * d, t, vib)
    y = lp(hp(y / 6, 140), 2300, 2)
    env = np.minimum(1, t / att) * np.where(t < dur, 1.0, np.exp(-(t - dur) / (rel * 0.35)))
    if trem > 0:
        env *= 1 - trem * 0.5 * (1 + np.sin(2 * np.pi * 11.5 * t))
    return y * env * 0.5 * a


def theremin(notes, t0, t1, a=1.0):
    """one continuous voice gliding between notes [(F_on, dur, midi)] (absolute film time), from t0 to t1"""
    t = tt(t1 - t0); F = t0 + t
    lf = np.full(len(t), np.nan); amp = np.zeros(len(t))
    for (on, d, m) in notes:
        i0, i1 = int((on - t0) * SR), int((on + d - t0) * SR)
        lf[max(0, i0):max(0, i1)] = np.log2(mf(m))
        amp[max(0, i0):max(0, i1)] = 1.0
    # hold the last pitch through gaps; glide (portamento ~70 ms)
    last = np.log2(mf(notes[0][2]))
    for i in range(len(lf)):
        if np.isnan(lf[i]):
            lf[i] = last
        else:
            last = lf[i]
    k = np.exp(-1 / (0.07 * SR))
    lf = signal.lfilter([1 - k], [1, -k], lf, zi=[lf[0] * k])[0]
    amp = signal.lfilter([1 - np.exp(-1 / (0.06 * SR))], [1, -np.exp(-1 / (0.06 * SR))], amp)
    # vibrato that blooms on long notes
    vib = 0.006 * np.sin(2 * np.pi * 6.1 * t) * (0.4 + 0.6 * sstep(0.0, 0.5, np.sin(np.pi * np.mod(t, 1.7) / 1.7)))
    f = 2 ** lf * (1 + vib)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.12 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)
    return y * amp * 0.55 * a


# ── the score ──
C, Am, F_, G, G7, Dm, E7 = 'C', 'Am', 'F', 'G', 'G7', 'Dm', 'E7'
CH = {'C': [60, 64, 67], 'Am': [57, 60, 64], 'F': [53, 57, 60], 'G': [55, 59, 62], 'G7': [55, 59, 62, 65],
      'Dm': [50, 53, 57], 'E7': [52, 56, 59, 62]}
ROOT = {'C': 48, 'Am': 45, 'F': 41, 'G': 43, 'G7': 43, 'Dm': 50, 'E7': 40}
# the tune: (beat, beats, midi) over four bars of C | Am | F | G …
THEME_A = [(0, 1, 76), (1, .5, 79), (1.5, .5, 76), (2, 1, 72), (3, 1, 67),
           (4, 1, 69), (5, .5, 72), (5.5, .5, 76), (6, 1.5, 81), (7.5, .5, 79),
           (8, 1, 77), (9, .5, 76), (9.5, .5, 74), (10, 1, 72), (11, 1, 69),
           (12, 1, 71), (13, .5, 74), (13.5, .5, 79), (14, 1, 77), (15, 1, 74)]
# … and its answer, home to C: C | Am | F G | C
THEME_B = [(0, 1, 76), (1, .5, 79), (1.5, .5, 76), (2, 1.5, 84), (3.5, .5, 83),
           (4, 1, 81), (5, 1, 76), (6, 1, 72), (7, 1, 76),
           (8, 1, 77), (9, 1, 81), (10, 1, 79), (11, 1, 74),
           (12, 3, 72)]
PROG_A = [C, Am, F_, G]
PROG_B = [C, Am, (F_, G), C]


class Sec:
    """a section: bars of 4/4 from F0 to F1 (its tempo follows)"""
    def __init__(self, F0, F1, bars):
        self.F0, self.F1, self.bars = F0, F1, bars
        self.spb = (F1 - F0) / (bars * 4)

    def F(self, beat):
        return self.F0 + beat * self.spb

    @property
    def bpm(self):
        return 60 / self.spb


class Score:
    def __init__(self, dur):
        self.n = int(dur * SR) + SR * 4
        self.bus = {k: np.zeros((2, self.n)) for k in ('cel', 'bass', 'drums', 'synth', 'brass', 'timp', 'str', 'ther', 'harp')}

    def put(self, bus, x, F, g=1.0, pan=0.0):
        i0 = int(round(F * SR))
        if i0 >= self.n or len(x) == 0:
            return
        if i0 < 0:
            x = x[-i0:]; i0 = 0
        n = min(len(x), self.n - i0)
        a = (pan + 1) * np.pi / 4
        self.bus[bus][0, i0:i0 + n] += x[:n] * g * np.cos(a)
        self.bus[bus][1, i0:i0 + n] += x[:n] * g * np.sin(a)


def chord_of(prog, bar):
    c = prog[bar % len(prog)]
    return c


def bar_chords(prog, bar):
    """[(beat offset in bar, beats, chord)] for a bar of a progression (a tuple splits the bar in halves)"""
    c = prog[bar % len(prog)]
    if isinstance(c, tuple):
        return [(0, 2, c[0]), (2, 2, c[1])]
    return [(0, 4, c)]


def melody(sc, sec, theme, inst, bus, g, pan=0.0, beat0=0, transpose=0, legato=1.0):
    for (b, d, m) in theme:
        F = sec.F(beat0 + b); dur = d * sec.spb * legato
        if inst == 'cel':
            x = celesta(m + transpose, max(1.6, dur * 2.5))
        elif inst == 'glock':
            x = glock(m + transpose, 1.8)
        elif inst == 'lead':
            x = lead(m + transpose, dur * 0.92)
        elif inst == 'brass':
            x = brass(m + transpose, dur * 0.95, 1.0)
        elif inst == 'str':
            x = strings(m + transpose, dur, 1.0, att=0.12, rel=0.5)
        else:
            raise ValueError(inst)
        sc.put(bus, x, F, g, pan)


def walking_bass(sc, sec, prog, bars, g, beat0=0, half=False):
    for bar in range(bars):
        for (ob, nb, c) in bar_chords(prog, bar):
            r = ROOT[c]
            if half:
                pattern = [(0, r), (2, r + 7)] if nb == 4 else [(0, r)]
            else:
                pattern = [(0, r), (1, r + 4 if c in ('C', 'F', 'G', 'G7') else r + 3), (2, r + 7), (3, r + 9)] if nb == 4 else [(0, r), (1, r + 7)]
            for (k, (bt, m)) in enumerate(pattern):
                b = beat0 + bar * 4 + ob + bt
                if b >= beat0 + bars * 4:
                    continue
                # the last beat of the bar leads chromatically into the next root
                if bt == 3 and not half:
                    nxt = prog[(bar + 1) % len(prog)]
                    nxt = nxt[0] if isinstance(nxt, tuple) else nxt
                    m = ROOT[nxt] + (1 if rng.uniform() < 0.5 else -1)
                sc.put('bass', pizz(m, 1.4 if half else 1.0, 0.85 + 0.15 * (bt == 0)), sec.F(b), g, -0.12)


def swing_kit(sc, sec, bars, g, beat0=0, fills=True):
    sw = 2 / 3                                   # the swung eighth
    for bar in range(bars):
        B = beat0 + bar * 4
        for bt in range(4):
            sc.put('drums', ride(0.8 if bt % 2 == 0 else 0.65), sec.F(B + bt), g, 0.35)
            if bt in (1, 3):
                sc.put('drums', ride(0.45), sec.F(B + bt + sw), g, 0.35)
                sc.put('drums', brush(0.8), sec.F(B + bt), g, -0.05)
                sc.put('drums', hat(0.5), sec.F(B + bt), g * 0.8, 0.25)
            sc.put('drums', swish(sec.spb * 0.9, 0.9), sec.F(B + bt), g, -0.1)
        sc.put('drums', kick(0.45), sec.F(B), g, 0.0)
        sc.put('drums', kick(0.3), sec.F(B + 2), g, 0.0)
        if fills and bar == bars - 1:
            for k, bt in enumerate([2 + sw, 3, 3 + sw]):
                sc.put('drums', brush(0.9 + 0.2 * k), sec.F(B + bt), g, -0.1)


def straight_kit(sc, sec, bars, g, beat0=0):
    for bar in range(bars):
        B = beat0 + bar * 4
        for e in range(8):
            sc.put('drums', hat(0.55 if e % 2 == 0 else 0.35), sec.F(B + e / 2), g, 0.3)
        for bt in (0, 2):
            sc.put('drums', kick(0.75), sec.F(B + bt), g, 0.0)
        sc.put('drums', kick(0.45), sec.F(B + 2.5), g, 0.0)
        for bt in (1, 3):
            sc.put('drums', snare(0.55), sec.F(B + bt), g, -0.05)


def arp16(sc, sec, prog, bars, g, beat0=0, octave=12, fc=2600):
    for bar in range(bars):
        for (ob, nb, c) in bar_chords(prog, bar):
            tones = CH[c]
            seq = [tones[0], tones[1], tones[2], tones[0] + 12, tones[2] + 12, tones[0] + 12, tones[2], tones[1]]
            for s in range(int(nb * 4)):
                m = seq[s % len(seq)] + octave
                b = beat0 + bar * 4 + ob + s / 4
                sc.put('synth', sq_pluck(m, sec.spb * 0.22, 0.8 + 0.2 * (s % 4 == 0), fc), sec.F(b), g, 0.25 * np.sin(s * 0.7))


def pad_chords(sc, sec, prog, bars, g, beat0=0, inst='str', octave=0, att=0.5, trem=0.0):
    for bar in range(bars):
        for (ob, nb, c) in bar_chords(prog, bar):
            F0 = sec.F(beat0 + bar * 4 + ob); dur = nb * sec.spb
            for k, m in enumerate(CH[c][:3]):
                if inst == 'str':
                    sc.put('str', strings(m + octave, dur, 0.8, att=att, rel=1.0, trem=trem), F0, g, (-0.4, 0.0, 0.4)[k])
                elif inst == 'brass':
                    sc.put('brass', brass(m + octave, dur * 0.9, 0.7), F0, g, (-0.3, 0.0, 0.3)[k])
            if inst == 'str':
                sc.put('str', strings(ROOT[c] + octave, dur, 0.6, att=att, rel=1.0, trem=trem), F0, g * 0.8, 0.0)


def celesta_arp(sc, sec, prog, bars, g, beat0=0, octave=12, every=0.5):
    for bar in range(bars):
        for (ob, nb, c) in bar_chords(prog, bar):
            tones = CH[c]
            for s in range(int(nb / every)):
                m = tones[s % len(tones)] + octave + (12 if (s // len(tones)) % 2 else 0)
                sc.put('cel', celesta(m, 2.0, 0.55), sec.F(beat0 + bar * 4 + ob + s * every), g, 0.3 * np.sin(s))


def upto(x, F, Fcut, fade=0.05):
    """a note that starts at F, stopped at Fcut (a short fade): something cut it off"""
    n = int((Fcut - F) * SR)
    if n >= len(x):
        return x
    x = x[:n + int(fade * SR)].copy()
    x[n:] *= np.linspace(1, 0, len(x) - n)
    return x


def render(cues):
    """cues: {'F': {name: film time}} for the anchors (see sound3.py); returns (2, n) at SR and the section table"""
    A = cues
    sc = Score(120.0)
    S = {}
    # ── the kitchen: celesta alone (the alarm is the downbeat) ──
    S['kitchen'] = s = Sec(5.0, 20.6, 6)
    melody(sc, s, THEME_A, 'cel', 'cel', 0.55, 0.1)
    celesta_arp(sc, s, [C, G7], 2, 0.35, beat0=16, octave=12, every=0.5)
    sc.put('cel', celesta(84, 3.0, 0.6), s.F(16), 0.4, 0.2)
    # ── the bowling alley: + pizzicato bass ──
    S['bowling'] = s = Sec(20.6, 29.75, 4)
    melody(sc, s, THEME_A, 'cel', 'cel', 0.5, 0.15)
    walking_bass(sc, s, PROG_A, 4, 0.9)
    # ── the diner: + brushes ──
    S['diner'] = s = Sec(29.75, 38.9, 4)
    melody(sc, s, THEME_B, 'cel', 'cel', 0.5, 0.15)
    walking_bass(sc, s, PROG_B, 4, 0.9)
    swing_kit(sc, s, 4, 0.7)
    # ── mission control: + synthesizer (arpeggio, and the tune on a square lead) ──
    S['lcc'] = s = Sec(38.9, 48.4, 4)
    melody(sc, s, THEME_A, 'lead', 'synth', 0.55, -0.1)
    arp16(sc, s, PROG_A, 4, 0.35)
    walking_bass(sc, s, PROG_A, 4, 0.85)
    straight_kit(sc, s, 4, 0.6)
    for bar in range(4):
        sc.put('cel', celesta(CH[PROG_A[bar]][2] + 24, 2.0, 0.5), s.F(bar * 4 + 2), 0.25, 0.4)
    # ── the countdown: two bars on G7, faster and louder; a roll, and the brass swelling in ──
    S['count'] = s = Sec(48.4, A['liftoff'], 2)
    arp16(sc, s, [G7, G7], 2, 0.38, fc=3200)
    for e in range(16):
        sc.put('bass', pizz(43, 0.5, 0.7 + 0.3 * e / 15), s.F(e / 2), 0.85, -0.1)
    sc.put('drums', roll(snare, s.F1 - s.F0, 14, 0.12, 0.85), s.F0, 0.55, -0.05)
    sc.put('timp', roll(lambda g: timp(43, g, 1.2), s.F1 - s.F0, 9, 0.1, 0.9), s.F0, 0.5, 0.0)
    for k, m in enumerate([55, 59, 62, 65]):
        x = brass(m, s.F1 - s.F0 - 0.05, 0.9) * np.linspace(0.15, 1.0, len(brass(m, s.F1 - s.F0 - 0.05, 0.9)))
        sc.put('brass', x, s.F0 + 0.05, 0.45, (-0.3, -0.1, 0.1, 0.3)[k])
    sc.put('drums', cym_swell(s.F1 - s.F0), s.F0, 0.5, 0.3)
    # ── liftoff: + brass, timpani: the tune as a fanfare ──
    S['liftoff'] = s = Sec(A['liftoff'], 60.0, 3)
    sc.put('drums', crash(1.0, 4.0), s.F0, 0.6, 0.3)
    sc.put('timp', timp(36, 1.0, 3.0), s.F0, 0.9, 0.0)
    melody(sc, s, THEME_A[:10], 'brass', 'brass', 0.7, 0.0)
    pad_chords(sc, s, [C, Am, (F_, G)], 3, 0.35, inst='brass', octave=-12)
    walking_bass(sc, s, [C, Am, (F_, G)], 3, 0.9, half=True)
    for bar in range(3):
        sc.put('timp', timp(ROOT[bar_chords([C, Am, (F_, G)], bar)[0][2]] - 12 + 24, 0.7), s.F(bar * 4), 0.6, 0.0)
        sc.put('drums', kick(0.8), s.F(bar * 4), 0.5, 0.0)
        sc.put('drums', snare(0.6), s.F(bar * 4 + 2), 0.4, 0.0)
    pad_chords(sc, s, [C, Am, (F_, G)], 3, 0.3, inst='str', att=0.6)
    celesta_arp(sc, s, [C, Am, (F_, G)], 3, 0.18, octave=24, every=0.5)
    # ── space: the rhythm falls away; strings take the tune, slow; the celesta glints ──
    S['space'] = s = Sec(60.0, 75.0, 4)
    melody(sc, s, THEME_A, 'str', 'str', 0.6, 0.0, transpose=-12)
    pad_chords(sc, s, PROG_A, 4, 0.32, inst='str', att=1.2)
    for k in range(24):
        b = rng.uniform(0, 16); c = PROG_A[int(b // 4)]
        sc.put('cel', celesta(rng.choice(CH[c]) + 24, 2.5, 0.35), s.F(b), 0.3, float(rng.uniform(-0.7, 0.7)))
    sc.put('timp', roll(lambda g: timp(36, g, 1.4), 2.4, 8, 0.05, 0.6), A['touchdown'] - 2.4, 0.4, 0.0)
    sc.put('timp', timp(36, 0.9, 3.0), A['touchdown'], 0.55, 0.0)
    # ── the Moon: + theremin (the tune, then its answer); a light bass in half time, celesta, strings ──
    S['moon'] = s = Sec(75.0, 94.5, 8)
    th = [(s.F(b), d * s.spb * 0.98, m - 12) for (b, d, m) in THEME_A] + [(s.F(16 + b), d * s.spb * 0.98, m - 12) for (b, d, m) in THEME_B]
    sc.put('ther', theremin(th, s.F0, s.F1 + 0.6), s.F0, 0.5, 0.05)
    walking_bass(sc, s, PROG_A + PROG_B, 8, 0.7, half=True)
    pad_chords(sc, s, PROG_A + PROG_B, 8, 0.2, inst='str', att=0.9)
    celesta_arp(sc, s, PROG_A + PROG_B, 8, 0.16, octave=24, every=1.0)
    # ── home: a sky full of everything… then silence over the gnome ──
    S['sky'] = s = Sec(94.5, A['quiet'], 1)
    for k, m in enumerate([43, 55, 59, 62, 65, 67]):
        sc.put('str', strings(m, s.F1 - s.F0, 0.9, att=0.25, rel=0.05, trem=0.8), s.F0, 0.5, (-0.4, -0.2, 0, 0.1, 0.25, 0.4)[k])
    for k, m in enumerate([55, 59, 62, 65]):
        sc.put('brass', brass(m, s.F1 - s.F0 - 0.04, 0.9), s.F0, 0.5, (-0.3, -0.1, 0.1, 0.3)[k])
    sc.put('timp', roll(lambda g: timp(43, g, 1.0), s.F1 - s.F0, 12, 0.3, 1.0), s.F0, 0.55, 0.0)
    sc.put('drums', cym_swell(s.F1 - s.F0), s.F0, 0.7, 0.3)
    sc.put('drums', roll(snare, s.F1 - s.F0, 16, 0.3, 0.9), s.F0, 0.45, -0.05)
    arp16(sc, Sec(94.5, A['quiet'], 1), [G7], 1, 0.3, fc=3500)
    # …and at the cut to the gnome everything stops at once, tails and all (6 ms, so it does not click): silence
    i_q, nf = int(A['quiet'] * SR), int(0.006 * SR)
    for b in sc.bus.values():
        b[:, i_q:i_q + nf] *= np.linspace(1, 0, nf)
        b[:, i_q + nf:] = 0
    # BONK — and the arc to the window: a harp sweeping up
    Fb = A['bonk']
    sc.put('timp', timp(43, 0.8, 1.8), Fb, 0.45, 0.0)
    sc.put('bass', pizz(31, 1.6, 1.0), Fb, 0.8, 0.0)
    gl = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91]
    Fw = A['window']
    for k, m in enumerate(gl):
        u = k / (len(gl) - 1)
        sc.put('harp', harp(m, 2.4, 0.7), Fb + 0.15 + (Fw - Fb - 0.15) * u ** 0.8, 0.45, -0.5 + u)
    # the held breath: the cube in the air (G7 suspended under shimmering strings), then PLOP — C major
    Fh, Fp = A['hit'], A['plop']
    sc.put('cel', celesta(91, 2.5, 0.7), Fh, 0.45, 0.2)
    for k, m in enumerate([43, 55, 60, 62, 65]):
        x = strings(m, Fp - Fw, 0.75, att=1.2, rel=0.25, trem=0.5)
        x *= np.linspace(0.35, 1.0, len(x)) ** 1.5
        sc.put('str', x, Fw, 0.45, (-0.4, -0.2, 0.0, 0.2, 0.4)[k])
    for k in range(14):
        b = rng.uniform(0, 1)
        sc.put('cel', celesta(int(rng.choice([79, 83, 86, 89, 91])), 2.2, 0.3), Fh + 0.2 + b * (Fp - Fh - 0.4), 0.3, float(rng.uniform(-0.6, 0.6)))
    sc.put('drums', cym_swell(Fp - Fw, 0.8), Fw, 0.4, 0.3)
    # PLOP: everyone, on C
    for k, m in enumerate([48, 55, 60, 64, 67, 72]):
        sc.put('str', strings(m, 5.5, 0.85, att=0.08, rel=2.5), Fp, 0.5, (-0.45, -0.25, -0.1, 0.1, 0.25, 0.45)[k])
    for k, m in enumerate([48, 55, 64, 67]):
        sc.put('brass', brass(m, 2.2, 0.75), Fp, 0.42, (-0.3, -0.1, 0.1, 0.3)[k])
    sc.put('timp', timp(36, 0.9, 3.5), Fp, 0.6, 0.0)
    sc.put('bass', pizz(36, 2.0, 1.0), Fp, 0.9, 0.0)
    sc.put('drums', crash(0.7, 5.0), Fp + 0.01, 0.4, 0.3)
    for k, m in enumerate([72, 76, 79, 84, 88, 91]):
        sc.put('cel', celesta(m, 4.0, 0.6), Fp + 0.06 * k, 0.4, -0.4 + 0.16 * k)
    sc.put('ther', theremin([(Fp + 0.05, 2.6, 72)], Fp + 0.05, Fp + 3.2) * np.linspace(1, 0, int((3.15) * SR) + 1)[:int(3.15 * SR)], Fp + 0.05, 0.28, 0.1)
    # ── the coda: the celesta alone, as at the start and at its tempo, over a soft string chord — until the alarm
    #    rings again and cuts the tune off in the middle of its phrase ──
    F0c, cut = A['plop'] + 3.0, A['ring2']
    S['coda'] = s = Sec(F0c, F0c + 12 * S['kitchen'].spb, 3)
    for (b, d, m) in THEME_A:
        if s.F(b) > cut - 0.15:
            break
        sc.put('cel', upto(celesta(m, 2.5, 0.5), s.F(b), cut), s.F(b), 0.5, 0.1)
    for bar, c in enumerate([C, Am, F_]):
        Fb = s.F(bar * 4)
        if Fb > cut - 0.3:
            break
        for k, m in enumerate(CH[c][:3]):
            sc.put('str', upto(strings(m, 4 * s.spb, 0.8, att=1.5, rel=1.0), Fb, cut), Fb, 0.16, (-0.4, 0.0, 0.4)[k])
        sc.put('str', upto(strings(ROOT[c], 4 * s.spb, 0.6, att=1.5, rel=1.0), Fb, cut), Fb, 0.16 * 0.8, 0.0)
    # ── the Moon over the valley: the theremin, softly, the first bar of the tune; the strings on C ──
    Fm = A['moon_shot']
    s = Sec(Fm + 0.4, Fm + 0.4 + 4 * 0.9, 1)
    sc.put('ther', theremin([(s.F(b), d * s.spb * 0.98, m - 12) for (b, d, m) in THEME_A[:5]], s.F0, s.F1 + 0.8), s.F0, 0.32, 0.05)
    for k, m in enumerate([48, 55, 64, 67]):
        sc.put('str', strings(m, A['fade_end'] - Fm, 0.5, att=1.5, rel=1.0), Fm, 0.3, (-0.4, -0.15, 0.15, 0.4)[k])
    # ── the title: the first note and the last ──
    for f, d, a in [(72, 0.0, 0.5), (67, 0.6, 0.3), (76, 1.2, 0.3), (72, 2.2, 0.5)]:
        sc.put('cel', celesta(f, 4.5, 0.6), A['title'] + d, a * 0.6, 0.0)
    return sc, S
