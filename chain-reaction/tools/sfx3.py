#!/usr/bin/env python3
"""The sound effects of CHAIN REACTION II — ONE SMALL PUSH, all synthesized (no samples): impacts by modal synthesis
(each material its own set of partials: maple pins, porcelain, a steel spoon, rubber, ceramic, plastic, glass),
rolling and sliding as filtered noise driven by speed, air as band-passed noise, the rocket as shaped noise with
shock crackle. Every function returns a mono float array at SR; sound3.py places them in rooms and mixes them.
"""
import numpy as np
from scipy import signal

SR = 48000
rng = np.random.default_rng(20261210)


# ── the kit ──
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


def noise(n):
    return rng.standard_normal(n)


def modal(partials, dur):
    """partials: [(freq, amp, decay_s)]"""
    t = tt(dur); y = np.zeros_like(t)
    for f, a, d in partials:
        if 20 < f < SR * 0.45:
            y += a * np.exp(-t / d) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28))
    return y


def burst(dur, decay, lo=200, hi=8000):
    t = tt(dur)
    return lp(hp(noise(len(t)) * np.exp(-t / decay), lo), hi)


def mix(*parts):
    """sum of (offset_s, array) pairs, as long as needed"""
    n = max(int(o * SR) + len(x) for o, x in parts)
    out = np.zeros(n)
    for o, x in parts:
        i = int(o * SR); out[i:i + len(x)] += x
    return out


def env_ad(n, att, dec):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(att, 1e-4)) * np.exp(-t / dec)


def slowed(x, s):
    """play at speed s (pitch and duration together), as a slow-motion camera would hear it"""
    if abs(s - 1) < 0.02:
        return x
    n = int(len(x) / s)
    return np.interp(np.arange(n) * s, np.arange(len(x)), x)


def sweep_bp(n_or_x, f0, f1, q=2.0, curve=1.0):
    """band-pass noise (or a given signal) whose centre glides f0 → f1"""
    x = noise(n_or_x) if isinstance(n_or_x, int) else n_or_x
    out = np.zeros_like(x); seg = 1024
    for s0 in range(0, len(x), seg):
        u = (s0 / max(1, len(x) - 1)) ** curve
        f = f0 * (f1 / f0) ** u
        lo = max(0, s0 - 4096)
        out[s0:s0 + seg] = bp(x[lo:s0 + seg], f, q)[s0 - lo:]
    return out


def tone(fpath, amp=None):
    """a sine following a per-sample frequency path"""
    ph = 2 * np.pi * np.cumsum(fpath) / SR
    y = np.sin(ph)
    return y if amp is None else y * amp


# ── materials ──
def wood(f, size=1.0, hard=1.0):
    """a lacquered maple body (bowling pin, block): a hollow knock, inharmonic partials, a short noise tick"""
    x = modal([(f, 0.6, 0.07 * size), (f * 2.32, 0.3 * hard, 0.04 * size), (f * 4.1, 0.14 * hard, 0.02 * size),
               (f * 6.3, 0.06 * hard, 0.01), (f * 0.55, 0.25, 0.05 * size)], 0.6 * size + 0.1)
    return mix((0, x), (0, burst(0.03, 0.002, 1500, 12000) * 0.4 * hard))


def porcelain(f, dur=1.4, a=1.0):
    return mix((0, modal([(f, 0.5, dur * 0.5), (f * 1.52, 0.33, dur * 0.4), (f * 2.41, 0.2, dur * 0.25),
                          (f * 3.62, 0.1, dur * 0.15)], dur)), (0, burst(0.02, 0.0015, 3000, 16000) * 0.3)) * a


def steel(f, dur=1.8, a=1.0):
    """a teaspoon, a bell, a pan: a free bar's partials (1, 2.76, 5.40, 8.93)"""
    return mix((0, modal([(f, 0.5, dur * 0.55), (f * 2.756, 0.35, dur * 0.35), (f * 5.404, 0.2, dur * 0.2),
                          (f * 8.933, 0.1, dur * 0.1)], dur)), (0, burst(0.01, 0.0008, 4000, 18000) * 0.35)) * a


def ceramic_bonk(f=640, a=1.0):
    """a garden gnome's hollow hat: BONK — a pitched hollow tok with a quick downward bend"""
    t = tt(0.9)
    bend = f * (1 + 0.18 * np.exp(-t / 0.012))
    body = tone(bend, np.exp(-t / 0.16)) * 0.6 + tone(bend * 2.37, np.exp(-t / 0.07)) * 0.25 + tone(bend * 3.9, np.exp(-t / 0.03)) * 0.12
    return mix((0, body), (0, burst(0.05, 0.004, 800, 9000) * 0.5)) * a


def rubber(f=170, a=1.0):
    """a rubber ball bouncing: a soft round thump with a little skin slap"""
    t = tt(0.35)
    th = tone(f * (1 + 0.4 * np.exp(-t / 0.008)), np.exp(-t / 0.05)) * 0.9
    return mix((0, th), (0, burst(0.04, 0.005, 300, 4000) * 0.25)) * a


def plastic(f=1800, a=1.0):
    """a hard plastic click (a button, a gumball, a capsule's lid)"""
    return mix((0, modal([(f, 0.4, 0.025), (f * 2.1, 0.25, 0.012), (f * 3.3, 0.12, 0.006)], 0.15)),
               (0, burst(0.02, 0.0015, 1200, 14000) * 0.5)) * a


def glass(f=2900, a=1.0, dur=1.2):
    return modal([(f, 0.4, dur * 0.4), (f * 2.32, 0.25, dur * 0.25), (f * 4.25, 0.12, dur * 0.12), (f * 0.61, 0.08, dur * 0.3)], dur) * a


def thud(f=90, size=1.0, a=1.0):
    """a soft heavy landing (a book, a sack, a pancake on a plate)"""
    t = tt(0.6 * size)
    return mix((0, tone(np.full(len(t), f) * (1 + 0.3 * np.exp(-t / 0.01)), np.exp(-t / (0.07 * size))) * 0.9),
               (0, lp(burst(0.15 * size, 0.02 * size, 40, 3000), 1500) * 0.6)) * a


def golf_click(a=1.0):
    """a golf ball on something hard: a high, dry tock"""
    return mix((0, modal([(2650, 0.4, 0.02), (4100, 0.3, 0.012), (6900, 0.15, 0.006)], 0.12)),
               (0, burst(0.015, 0.001, 2000, 16000) * 0.5)) * a


# ── motion ──
def whoosh(dur, f0=500, f1=2500, q=1.6, a=1.0, shape=2.0):
    t = tt(dur)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** shape
    return sweep_bp(len(t), f0, f1, q) * env * a


def roll(speeds, base=55.0, a=1.0, holes=True, grit=1.0):
    """a heavy ball rolling on maple: a low rumble rising with speed, the thump of the finger holes once a turn,
    and fine grit. speeds: m/s per sample (any array as long as the roll)"""
    n = len(speeds); v = np.maximum(speeds, 0)
    rum = lp(noise(n), 160, 4) * (v / 8.0) ** 0.8 * 2.2
    body = bp(noise(n), base * 2.0, 3.0) * (v / 8.0) * 0.6
    gr = hp(noise(n), 2500) * (v / 8.0) ** 1.5 * 0.05 * grit
    y = rum + body + gr
    if holes:
        circ = 0.68                                       # a 21.6 cm ball's circumference
        ph = np.cumsum(v / circ) / SR
        k = np.floor(ph)
        hit = np.zeros(n); hit[1:] = np.diff(k) > 0
        y += lp(hit * 30.0, 200) * 0.5
    return y * a


def slide(dur, f=900, a=1.0):
    """something sliding on a counter: band noise, scraping"""
    t = tt(dur)
    x = bp(noise(len(t)), f, 1.2) * (0.6 + 0.4 * np.abs(lp(noise(len(t)), 30)))
    return x * np.minimum(1, t / 0.02) * np.minimum(1, (dur - t) / 0.03) * a


def rattle(dur, rate=28, f=2200, a=1.0, spread=0.35):
    """small hard things tumbling: random clicks"""
    out = np.zeros(int((dur + 0.2) * SR))
    tk = 0.0
    while tk < dur:
        x = plastic(f * (1 + spread * rng.uniform(-1, 1)), rng.uniform(0.3, 1.0))
        i = int(tk * SR); out[i:i + len(x)] += x[:len(out) - i]
        tk += rng.exponential(1 / rate)
    return out * a


# ── the places ──
def sizzle(dur, a=1.0):
    """a griddle: crackle over a hiss"""
    n = int(dur * SR)
    hiss = hp(noise(n), 3000) * 0.08
    pops = (rng.uniform(size=n) < 0.0009).astype(float) * rng.uniform(0.3, 1.0, n)
    cr = hp(lp(pops * noise(n) * 6, 9000), 1500)
    return (hiss + cr * 0.25) * a


def fridge_hum(dur, a=1.0):
    t = tt(dur)
    y = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * g for f, g in [(60, 0.5), (120, 0.35), (180, 0.15), (240, 0.08)])
    return lp(y + lp(noise(len(t)), 300) * 0.3, 800) * a


def babble(dur, voices=8, a=1.0):
    """a room of people, far off: formant-like bands that come and go (no words)"""
    n = int(dur * SR); y = np.zeros(n)
    for _ in range(voices):
        f1 = rng.uniform(350, 800); f2 = rng.uniform(1100, 2200)
        syl = np.abs(lp(noise(n), rng.uniform(3, 6))) * 3       # syllables
        on = (lp(noise(n), 0.3) > rng.uniform(-0.1, 0.2)).astype(float)
        on = lp(on, 4)
        v = (bp(noise(n), f1, 4) + bp(noise(n), f2, 6) * 0.5) * syl * on
        y += v
    y = lp(y, 3500)
    return y / (np.sqrt(np.mean(y ** 2)) + 1e-12) * 0.1 * a       # rms 0.1 at a = 1


def hall_tone(dur, f=45, a=1.0):
    t = tt(dur)
    return (lp(noise(len(t)), 120, 2) * 0.8 + np.sin(2 * np.pi * f * t) * 0.05) * a


def fans(dur, a=1.0):
    """mission control: equipment fans and a mains hum"""
    t = tt(dur)
    y = bp(noise(len(t)), 420, 0.7) * 0.4 + lp(noise(len(t)), 900) * 0.3
    y += sum(np.sin(2 * np.pi * f * t) * g for f, g in [(50, 0.04), (100, 0.03), (150, 0.015)])
    return y * a


def beep(f=1000, dur=0.12, a=1.0, square=False):
    t = tt(dur)
    w = signal.square(2 * np.pi * f * t) * 0.5 if square else np.sin(2 * np.pi * f * t)
    return lp(w, 6000) * np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.006) * a


def quindar(on=True, a=1.0):
    """the radio-loop tone that keys a transmission on (2525 Hz) and off (2475 Hz)"""
    return beep(2525 if on else 2475, 0.25, a)


def squelch(dur=0.35, a=1.0):
    """a radio channel opening: band-limited static"""
    t = tt(dur)
    return bp(noise(len(t)), 1700, 0.8) * np.minimum(1, t / 0.01) * np.minimum(1, (dur - t) / 0.05) * 0.4 * a


def chirp_bird(a=1.0):
    """a small bird phrase (returns the phrase)"""
    k = rng.integers(2, 6); parts = []; t0 = 0.0
    base = rng.uniform(2600, 5200)
    for _ in range(k):
        d = rng.uniform(0.04, 0.12); t = tt(d)
        f = base * (1 + 0.25 * np.sin(np.pi * t / d) * rng.choice([-1, 1])) + rng.uniform(-300, 300)
        parts.append((t0, tone(f, np.sin(np.pi * t / d) ** 2)))
        t0 += d + rng.uniform(0.02, 0.09)
    return mix(*parts) * a


def wind(n, a=1.0, fc=500):
    y = lp(noise(n), fc, 2)
    m = 0.7 + 0.3 * np.sin(2 * np.pi * 0.13 * np.arange(n) / SR) * np.sin(2 * np.pi * 0.07 * np.arange(n) / SR + 1)
    return y * m * a


# ── the rocket ──
def engine(dur, a=1.0, crackle=1.0, dist_lp=None):
    """a big liquid engine heard in the open: a broad roar, sub-bass, and the crackle of shock fronts
    (sharp N-wave pops) — the sound that makes a launch tear rather than hiss"""
    n = int(dur * SR)
    roar = lp(noise(n), 900, 2) * 0.9 + bp(noise(n), 180, 0.8) * 0.7
    sub = lp(noise(n), 45, 4) * 2.5
    m = 1 + 0.25 * lp(noise(n), 6) * 8
    pops = (rng.uniform(size=n) < 0.0022).astype(float) * rng.uniform(0.3, 1.0, n) * rng.choice([-1, 1], n)
    k = np.array([1, 0.6, -0.9, -0.7, 0.4, 0.2])          # an N-wave, a few samples long
    cr = np.convolve(pops, k, mode='same')
    cr = hp(cr, 600) * 1.8 * crackle
    y = (roar * m + sub + cr)
    if dist_lp:
        y = lp(y, dist_lp)
    return y * a


def sonic_boom(a=1.0, gap=0.42):
    """a returning booster: two sharp booms, a short gap between (nose and tail shocks)"""
    def one():
        t = tt(1.6)
        n_wave = np.where(t < 0.012, 1 - 2 * t / 0.012, 0.0) * 1.0
        b = lp(n_wave, 1800) * 2.0 + lp(noise(len(t)), 120, 4) * np.exp(-t / 0.35) * 1.4
        return b + lp(noise(len(t)), 900) * np.exp(-t / 0.12) * 0.3
    return mix((0, one()), (gap, one() * 0.85)) * a


def vent_hiss(dur, a=1.0):
    """cryogenic venting from the rocket on the pad: a steady white hiss with gusts"""
    n = int(dur * SR)
    return hp(noise(n), 1200) * (0.7 + 0.3 * lp(noise(n), 2) * 6) * 0.25 * a


def pneumatic(dur=0.9, a=1.0):
    """a pneumatic tube: the capsule sucked away — a rising whoosh with a pipe resonance"""
    x = whoosh(dur, 300, 1800, 1.2, 1.0, 1.2)
    t = tt(dur)
    pipe = bp(noise(len(t)), 260, 6) * np.sin(np.pi * t / dur) * 0.6
    return (x + pipe) * a


def whistle_fall(dur, f0=2600, f1=900, a=1.0):
    """something small falling fast out of the sky: a falling whistle over a rush of air"""
    t = tt(dur); u = t / dur
    f = f0 * (f1 / f0) ** u
    w = tone(f * (1 + 0.004 * np.sin(2 * np.pi * 6 * t)), u ** 0.8 * 0.35)
    rush = sweep_bp(len(t), 1500, 600, 1.0) * u ** 1.5 * 0.8
    return (w + rush) * np.minimum(1, (dur - t) / 0.02) * a


def bubble(f0=650, a=1.0):
    """a drop into tea: the bubble's rising ring (Minnaert), and a little splash"""
    t = tt(0.14)
    f = f0 + 900 * (t / 0.14) ** 1.5
    x = tone(f, np.exp(-t / 0.04)) + burst(0.14, 0.02, 300, 5000) * 0.6
    return x


def bell_ring(dur, f=2350, rate=17.0, a=1.0):
    """an alarm clock: a hammer between two bells"""
    out = np.zeros(int((dur + 1.5) * SR)); k = 0
    for tk in np.arange(0, dur, 1 / rate):
        ff = f if k % 2 == 0 else f * 1.06
        x = modal([(ff, 0.4, 0.5), (ff * 2.32, 0.2, 0.25), (ff * 0.71, 0.15, 0.3), (ff * 3.9, 0.08, 0.08)], 1.2)
        i0 = int(tk * SR); out[i0:i0 + len(x)] += x[:len(out) - i0] * (0.85 + 0.15 * rng.uniform())
        k += 1
    return out * 0.25 * a


def tick(a=1.0):
    return mix((0, modal([(3400, 0.4, 0.008), (5200, 0.2, 0.004)], 0.05)), (0, burst(0.01, 0.0008, 2500, 14000) * 0.3)) * a


def felt(a=1.0, f=55):
    """on the Moon there is no air: an impact is felt through the ground (and the suit), low and soft"""
    t = tt(0.7)
    return mix((0, np.sin(2 * np.pi * f * t) * np.exp(-t / 0.09)), (0, lp(burst(0.35, 0.04, 30, 400), 300) * 0.5)) * a


# ── sounds add by overlaying ──
class Snd(np.ndarray):
    """A mono sound. Adding two sounds of different lengths plays both from the same start (the shorter one is padded
    with silence) instead of failing to broadcast: `thud + steel` is a thud with a ring in it."""
    def __add__(self, o):
        if isinstance(o, np.ndarray) and self.ndim == o.ndim == 1 and len(self) != len(o) and min(len(self), len(o)) > 1:
            out = np.zeros(max(len(self), len(o)))
            out[:len(self)] += np.asarray(self); out[:len(o)] += np.asarray(o)
            return out.view(Snd)
        return np.ndarray.__add__(self, o)
    __radd__ = __add__


def _as_snd(f):
    def g(*a, **k):
        y = f(*a, **k)
        return y.view(Snd) if isinstance(y, np.ndarray) and y.ndim == 1 else y
    g.__name__, g.__doc__ = f.__name__, f.__doc__
    return g


for _k in ['lp', 'hp', 'bp', 'noise', 'modal', 'burst', 'mix', 'slowed', 'sweep_bp', 'tone', 'wood', 'porcelain', 'steel',
           'ceramic_bonk', 'rubber', 'plastic', 'glass', 'thud', 'golf_click', 'whoosh', 'roll', 'slide', 'rattle', 'sizzle',
           'fridge_hum', 'babble', 'hall_tone', 'fans', 'beep', 'quindar', 'squelch', 'chirp_bird', 'wind', 'engine',
           'sonic_boom', 'vent_hiss', 'pneumatic', 'whistle_fall', 'bubble', 'bell_ring', 'tick', 'felt']:
    globals()[_k] = _as_snd(globals()[_k])
