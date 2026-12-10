#!/usr/bin/env python3
"""Sound for CHAIN REACTION II — ONE SMALL PUSH.

The score is score3.py: one tune, and one more instrument for every place the chain goes. This is everything else —
every event the chain makes (tools/audio3_cues.mjs lists them, in screen time), heard from where the camera is
(distance, side, the speed of sound for the rocket) and in the room it is in: a kitchen, a garden, a bowling alley,
a diner, mission control, a launch pad in a valley. In orbit and on the Moon there is no air: there the chain is felt,
not heard (low, soft, dry — through the ground and the suit), and the score plays. The rooms have their own life
(a clock, birds, a griddle, other lanes, the fans of the consoles). Slow motion slows the sounds with it.
Mix: a fader per place and for the score, the score ducking under the big moments; master at −15 LUFS (BS.1770),
a look-ahead limiter at −1 dBFS.
    python3 tools/sound3.py [cues=out/audio3/cues.json] [out=out/audio3/soundtrack.wav] [levels.json]
"""
import json
import os
import sys
import wave

import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import score3                                    # noqa: E402
import sfx3 as X                                 # noqa: E402
from sfx3 import SR, tt, lp, hp, bp, noise, mix, slowed   # noqa: E402

rng = np.random.default_rng(1207)
CUES = sys.argv[1] if len(sys.argv) > 1 else 'out/audio3/cues.json'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'out/audio3/soundtrack.wav'
C = json.load(open(CUES))
DUR = C['DUR']
NS = int(DUR * SR) + SR
cam = np.array(C['cam'], dtype=float)           # F S speed shot px py pz fx fy fz rx ry rz focal fade
HZ = C['HZ']
SHOTS = C['shots']
EV = C['events']
LOCS = C['locs']
T = np.arange(NS) / SR


def cam_at(F):
    i = min(max(F * HZ, 0.0), len(cam) - 1.001)
    i0 = int(i); w = i - i0
    if cam[i0][3] != cam[i0 + 1][3]:             # never blend two shots' cameras across a cut
        return cam[i0 + (1 if w > 0.5 else 0)]
    return cam[i0] * (1 - w) + cam[i0 + 1] * w


def shot_at(F):
    return SHOTS[int(cam_at(F)[3] + 0.5)]


# ── the places: a bus each, with its own room ──
PLACES = ['kitchen', 'garden', 'bowling', 'diner', 'lcc', 'pad', 'orbit', 'descent', 'moon']
BUS = {k: np.zeros((2, NS)) for k in PLACES}
D0 = {'kitchen': 0.45, 'garden': 1.6, 'bowling': 2.2, 'diner': 0.55, 'lcc': 1.0, 'pad': 250.0, 'orbit': 40.0, 'descent': 40.0, 'moon': 1.6}


def place_at(F):
    """the place the picture is in at film time F"""
    for l in LOCS:
        if l['f0'] <= F < l['f1']:
            return l['name']
    return LOCS[-1]['name']


def put(place, x, F, g=1.0, pan=0.0):
    """mix mono x into a place's bus at film time F, constant-power pan (−1 left … 1 right)"""
    if place not in BUS or len(x) == 0:
        return
    b = BUS[place]
    i0 = int(round(F * SR))
    if i0 >= NS:
        return
    if i0 < 0:
        x = x[-i0:]; i0 = 0
    n = min(len(x), NS - i0)
    a = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    b[0, i0:i0 + n] += x[:n] * g * np.cos(a)
    b[1, i0:i0 + n] += x[:n] * g * np.sin(a)


def put_st(place, y, F, g=1.0):
    """a stereo (2, n) bed"""
    i0 = int(round(F * SR))
    if i0 >= NS:
        return
    n = min(y.shape[1], NS - i0)
    BUS[place][:, i0:i0 + n] += y[:, :n] * g


def where(e, F=None, d0=None):
    """gain, pan, distance of an event's position from the camera at its time"""
    F = e['F'] if F is None else F
    if 'p' not in e:
        return 1.0, 0.0, 0.0
    c = cam_at(F)
    d = np.array(e['p'], dtype=float) - c[4:7]
    dist = float(np.linalg.norm(d)) + 1e-6
    pan = float(np.clip(np.dot(d / dist, c[10:13]) * 1.15, -0.85, 0.85))
    k = d0 if d0 is not None else D0.get(e['loc'], 1.0)
    return k / (k + dist) * 2.0, pan, dist


def rate_of(e):
    r = e.get('rate')
    return 1.0 if r is None else max(0.12, float(r)) ** 0.5


def ev_put(e, x, g=1.0, place=None, d0=None, pan_off=0.0, slow=True):
    """place an event's sound: where it is, slowed with its clock"""
    gg, pan, _ = where(e, d0=d0)
    if slow:
        x = slowed(x, rate_of(e))
    put(place or e['loc'], x, e['F'], g * gg, pan + pan_off)


def felt(x, fc=380):
    """no air: only what comes through the ground and the suit"""
    return lp(lp(x, fc, 2), fc * 1.5, 2) * 1.6


# the continuous sounds: <kind>_on … <kind>_off
def span_of(e):
    """the _off that ends an _on: the next one of its kind (the place may have changed under it, as the ship's
    engine goes from orbit to the descent); without one, the event's dur (or 0.4 s)"""
    base = e['kind'][:-3]
    for f in EV:
        if f['kind'] == base + '_off' and f['F'] >= e['F'] - 1e-6:
            return f
    return {'F': min(DUR, e['F'] + e.get('dur', 0.4)), 'kind': base + '_off', 'loc': e['loc']}


def edge_env(n, a_in, a_out):
    """attack / release (s) at the ends of a span; a cut gets 8 ms"""
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a_in, 0.008)) * np.minimum(1, np.maximum(0, (n / SR - t)) / max(a_out, 0.008))


# ── events ──
first = {}
for e in EV:
    first.setdefault(e['kind'], e)


def kitchen_garden(e):
    k = e['kind']; a = e.get('a', 1.0)
    if k == 'alarm_on':
        off = span_of(e)
        dur = off['F'] - e['F'] + off.get('fade', 0.6)
        y = X.bell_ring(dur, 2350, 17)
        n = len(y); t = np.arange(n) / SR
        fade0 = off['F'] - e['F']
        y *= np.clip(1 - (t - fade0) / max(off.get('fade', 0.6), 0.05), 0, 1)
        ev_put(e, y, 0.55)
        # the bell's body: the clock rattles on the wood while it rings
        r = lp(X.rattle(dur, 40, 900, 0.5, 0.2), 2500)
        tr = np.arange(len(r)) / SR
        ev_put(e, r * np.clip(1 - (tr - fade0) / max(off.get('fade', 0.6), 0.05), 0, 1), 0.08)
    elif k == 'clock_nudge':
        ev_put(e, X.wood(1800, 0.5) * 0.6 + X.steel(3100, 0.4, 0.3), 0.5)
    elif k == 'domino_click':
        h = e.get('h', 0.04)
        f = 2600 * (0.045 / max(h, 0.01)) ** 0.55
        ev_put(e, X.wood(f, 0.5 + 2 * h, 1.3) * (0.5 + 0.5 * a), 0.55)
    elif k == 'domino_book':
        ev_put(e, X.wood(1300, 0.6, 1.2) * 0.6 + X.thud(180, 0.4, 0.5), 0.6)
    elif k == 'book_thud':
        ev_put(e, X.thud(120 + 60 * (1 - a), 0.8 + 0.4 * a, 1.0) + lp(X.burst(0.12, 0.03, 300, 4000), 3000) * 0.35, 0.75)
    elif k == 'book_spoon':
        ev_put(e, X.thud(95, 1.2, 1.0) + X.steel(2650, 1.6, 0.55), 0.65)
    elif k == 'spoon_slap':
        ev_put(e, X.steel(2400, 1.1, 0.7) + X.wood(900, 0.4, 0.8) * 0.6, 0.5)
    elif k == 'spoon_rattle':
        ev_put(e, X.steel(2400 * (1 + 0.02 * e.get('i', 1)), 0.5, 0.35 * a + 0.1), 0.5)
    elif k == 'ball_launch':
        ev_put(e, X.rubber(210, 0.9) + X.whoosh(0.35, 600, 2200, 1.4, 0.6), 0.5)
    elif k == 'ball_window':
        ev_put(e, X.whoosh(0.7, 500, 1600, 1.2, 0.9), 0.6, d0=3.0)
    elif k == 'ball_bounce':
        on = e.get('on') or on_path(e['p'])
        x = X.rubber(150 + 30 * a, 0.6 + 0.6 * a)
        if on == 'path':        # gravel: a crunch with it
            x = x + hp(X.burst(0.09, 0.02, 1500, 9000), 1200) * 0.5 * a
        else:                   # the lawn: softer, duller
            x = lp(x, 900) * 0.7 + lp(X.burst(0.06, 0.015, 200, 2500), 1500) * 0.25 * a
        ev_put(e, x, 0.8)
    elif k == 'book_land':
        ev_put(e, X.thud(140, 0.5, 0.8) + X.wood(600, 0.4, 0.5) * 0.5, 0.6)
    elif k == 'putt_bounce':
        ev_put(e, X.plastic(1000, 0.4) * (0.3 + 0.7 * a), 0.5)
    elif k == 'gnome_bonk':
        ev_put(e, X.ceramic_bonk(700, 0.8) + X.rubber(190, 0.7), 0.9)
    elif k == 'gnome_rock':
        ev_put(e, X.ceramic_bonk(430, 0.25 * a + 0.05) * 0.7 + X.thud(140, 0.3, 0.25 * a), 0.6)
    elif k == 'ball_roll_on':
        off = span_of(e); dur = off['F'] - e['F']
        n = int(dur * SR); sp = np.linspace(2.0, 0.6, n)
        x = lp(X.roll(sp, 50, 0.5, holes=False, grit=0.4), 1800)
        x *= edge_env(n, 0.05, 0.1)
        ev_put(e, x, 0.35)
    elif k == 'putt_drop':
        i = e.get('i', 0)
        x = X.plastic(1100 - 150 * i, 0.9 * a + 0.1) + X.thud(220, 0.25, 0.5 * a)
        if i == 0:
            x = mix((0, x), (0.01, X.rattle(0.25, 30, 1500, 0.3)))
        ev_put(e, x, 0.75)
    elif k in ('rumble_on', 'cup_chatter_on', 'rumble_off', 'cup_chatter_off'):
        pass                                     # (the rumble shot: see launch_home below)


# the garden's gravel path: its centre x along z (from film2/layout.js pathAt), half a metre wide
PATH_Z = [0.0, 1.85, 3.0, 4.3, 5.0, 5.7, 5.97, 8.0]
PATH_X = [0.0, 0.099, 0.324, 0.691, 0.926, 1.18, 1.282, 1.9]


def on_path(p):
    return 'path' if abs(p[0] - np.interp(p[2], PATH_Z, PATH_X)) < 0.5 else 'lawn'


def bowling(e):
    k = e['kind']; a = e.get('a', 1.0)
    if k == 'return_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        sp = np.interp(np.arange(n), [0, n * 0.2, n * 0.8, n], [0.3, 1.2, 0.8, 0.0])
        ev_put(e, X.roll(sp, 70, 0.7, holes=True, grit=0.6) * edge_env(n, 0.1, 0.15), 0.45)
    elif k == 'return_clunk':
        ev_put(e, X.thud(85, 1.0, 1.0) + X.steel(620, 0.6, 0.35) + X.plastic(500, 0.5), 0.95)
    elif k == 'rail_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        sp = np.full(n, 2.2)
        x = X.roll(sp, 90, 0.6, holes=True, grit=1.4) + bp(noise(n), 1900, 8) * 0.08 + bp(noise(n), 3700, 10) * 0.05
        ev_put(e, x * edge_env(n, 0.03, 0.03), 0.45)
    elif k == 'bowling_thud':
        ev_put(e, X.thud(62, 1.6, 1.0 * (0.5 + 0.5 * a)) + X.wood(310, 1.2, 0.6) * 0.6, 1.1)
    elif k == 'bowling_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        sp = np.full(n, 7.5)
        x = X.roll(sp, 60, 1.0, holes=True, grit=1.0)
        ev_put(e, x * edge_env(n, 0.02, 0.05), 0.55, slow=False)
    elif k == 'pin_strike':
        f = 820 + 60 * rng.standard_normal()
        ev_put(e, X.wood(f, 1.1, 1.5) * (0.6 + 0.6 * a) + X.burst(0.08, 0.01, 600, 9000) * 0.5 * a, 1.0)
    elif k == 'pin_clatter':
        f = 900 + 120 * rng.standard_normal()
        ev_put(e, X.wood(f, 0.9, 1.3) * (0.35 + 0.65 * a), 0.8)
    elif k == 'pin_fall':
        on = e.get('on', 'deck')
        f = {'deck': 520, 'gutter': 380, 'kickback': 450, 'pit': 160, 'cushion': 140, 'pinsetter': 700}.get(on, 500)
        x = X.wood(f * (1 + 0.08 * rng.standard_normal()), 0.9, 0.9) * (0.3 + 0.7 * a)
        if on in ('pit', 'cushion'):
            x = lp(x, 900) + X.thud(90, 0.6, 0.6 * a)
        if on == 'gutter':
            x = x + bp(X.burst(0.3, 0.08, 200, 3000), 300, 3) * 0.6 * a
        if on == 'pinsetter':
            x = x + X.steel(820, 0.8, 0.3 * a)
        ev_put(e, x, 0.75)
    elif k == 'ball_pit':
        ev_put(e, X.thud(55, 1.6, 0.8 * a + 0.2) + lp(X.burst(0.4, 0.1, 40, 900), 600) * 0.5, 0.9)
    elif k == 'pin_teeter_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        # its base rocking round on the deck: a soft knock each turn, faster and faster
        rate = np.linspace(3.0, 9.0, n)
        ph = np.cumsum(rate) / SR
        hits = np.zeros(n); hits[1:] = np.diff(np.floor(ph)) > 0
        x = np.convolve(hits, X.wood(560, 0.35, 0.6)[:int(0.15 * SR)])[:n] * 0.6 + lp(noise(n), 400) * 0.08
        ev_put(e, x * edge_env(n, 0.1, 0.02), 0.6)
    elif k == 'score_strike':
        # the scoring screen: a little synth fanfare, in the score's key
        parts = []
        for j, m in enumerate([72, 76, 79, 84]):
            parts.append((j * 0.07, X.beep(score3.mf(m), 0.16 if j < 3 else 0.5, 0.5, square=True)))
        put('bowling', lp(mix(*parts), 5000), e['F'], 0.10, 0.25)


def rock_ticks(e, F0, F1):
    """a ball rocking in a teaspoon's bowl, smaller and smaller: a soft tick each way (slowed with its clock)"""
    tk, j = F0, 0
    while tk < F1:
        u = (tk - F0) / max(F1 - F0, 0.1)
        gg, pan, _ = where(e, F=tk)
        put(e['loc'], X.steel(2900 * (1 + 0.01 * (j % 2)), 0.12, 0.25 * (1 - u) ** 1.5), tk, 0.4 * gg, pan)
        tk += 0.33 * (1 - 0.5 * u) / max(rate_of(e), 0.3); j += 1


def diner(e):
    k = e['kind']; a = e.get('a', 1.0)
    if k == 'crank_ratchet':
        dur = e.get('dur', 0.5)
        ev_put(e, X.rattle(dur, 22, 1600, 0.9, 0.08) + lp(noise(int(dur * SR)), 600) * 0.05, 0.55)
    elif k == 'flap_rattle_on':
        if 'taps' in e:                          # the flap knocked a little way open at each turn of the crank
            for Ft, at in e['taps']:
                ev_put(dict(e, F=Ft), X.rattle(0.09, 45, 2600, 0.6, 0.3) * (0.3 + 0.7 * at) + X.steel(2300, 0.15, 0.2 * at), 0.45)
        else:
            off = span_of(e); dur = off['F'] - e['F']
            ev_put(e, X.rattle(dur, 18, 2600, 0.6, 0.2), 0.4)
    elif k == 'flap_rattle':
        ev_put(e, X.rattle(0.09, 45, 2600, 0.6, 0.3) * (0.3 + 0.7 * a) + X.steel(2300, 0.15, 0.2 * a), 0.45)
    elif k == 'gumball_rock_on':
        rock_ticks(e, e['F'], span_of(e)['F'])
    elif k == 'spoon_recoil':
        ev_put(e, X.steel(2700, 0.4, 0.3 + 0.6 * a) + X.wood(1100, 0.3, 0.3 * a), 0.5)
    elif k == 'gumball_out':
        ev_put(e, X.rattle(0.35, 30, 1900, 0.7, 0.25) + X.steel(1500, 0.4, 0.2), 0.6)
    elif k == 'flap_clack':
        ev_put(e, X.steel(2100, 0.35, 0.5 * a + 0.1) + X.plastic(1700, 0.5 * a), 0.55)
    elif k == 'gumball_drop':
        ev_put(e, X.plastic(1500, 1.0) + X.thud(260, 0.2, 0.4), 0.8)
    elif k == 'gumball_bounce':
        ev_put(e, X.plastic(1600, 0.4 + 0.6 * a), 0.7)
    elif k == 'gumball_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        x = bp(noise(n), 1200, 1.2) * 0.25 + lp(noise(n), 300) * 0.15
        ev_put(e, x * edge_env(n, 0.03, 0.03), 0.4)
    elif k == 'gumball_spoon_on':
        off = span_of(e); Fc = e.get('clink', off['F']); n = int((Fc - e['F']) * SR)
        if n > 0:                                # it runs down into the teaspoon's bowl: a thin, ringing roll
            x = (bp(noise(n), 2900, 14) + bp(noise(n), 4400, 16) * 0.6) * 0.5
            ev_put(e, x * edge_env(n, 0.01, 0.02), 0.5)
        rock_ticks(e, Fc, off['F'])              # …and rocks there, smaller and smaller
    elif k == 'gumball_clink':
        ev_put(e, X.glass(3300, 0.9, 0.9), 0.75)
    elif k == 'spoon_rattle' and e.get('recoil'):  # the teaspoon, flicked, bouncing on the counter
        ev_put(e, X.steel(2700, 0.4, 0.3 + 0.6 * a) + X.wood(1100, 0.3, 0.3 * a), 0.5)
    elif k == 'spoon_rattle':
        ev_put(e, X.steel(2700 * (1 + 0.03 * e.get('i', 0)), 0.45, 0.3 + 0.5 * a) + X.porcelain(3800, 0.3, 0.2 * a), 0.55)
    elif k == 'condiment_clink':
        what = e.get('what', 'salt')
        if what == 'ketchup':
            x = X.thud(240, 0.4, 0.8) + bp(X.burst(0.15, 0.03, 200, 3000), 700, 3) * 0.6
        elif what == 'sugar':
            x = X.glass(2200, 1.0, 0.9) + X.steel(3300, 0.6, 0.3)
        else:
            x = X.glass(2900 if what == 'salt' else 2600, 1.0, 0.9) + X.steel(4100, 0.3, 0.2)
        ev_put(e, x * (0.6 + 0.4 * a), 0.7)
    elif k == 'turner_snap':
        t = tt(0.6)
        twang = X.tone(310 * (1 + 0.05 * np.exp(-t / 0.05)), np.exp(-t / 0.18)) * 0.5
        ev_put(e, X.steel(1100, 0.6, 0.7) + twang + X.thud(160, 0.3, 0.5), 0.8)
    elif k == 'pancake_flip':
        dur = e.get('dur', 0.8)
        ev_put(e, X.whoosh(dur, 250, 900, 1.0, 0.8, 1.5), 0.45)
    elif k == 'spoon_flick':
        ev_put(e, X.steel(2900, 0.9, 0.9) + lp(X.thud(200, 0.3, 0.5), 1500), 0.7)
    elif k == 'pancake_slap':
        x = lp(X.burst(0.18, 0.025, 150, 4000), 2500) * 1.2 + X.thud(130, 0.4, 0.6)
        ev_put(e, x, 0.8)
    elif k == 'tube_in':
        ev_put(e, X.plastic(800, 0.9) + X.thud(200, 0.3, 0.4), 0.65)
    elif k == 'lid_clack':
        ev_put(e, X.plastic(1300, 0.5 + 0.5 * a) + X.steel(1800, 0.3, 0.2 * a), 0.55)
    elif k == 'tube_whoosh':
        # sucked away — the whoosh carries on over the cut into the control room
        ev_put(e, X.pneumatic(1.3, 1.0), 0.6, d0=2.0)


def lcc(e):
    k = e['kind']; a = e.get('a', 1.0)
    if k in ('tube_pop', 'tube_arrive'):
        # the capsule coming down the pipe to the console (a hollow rush, nearer and nearer)…
        dur = 1.3; n = int(dur * SR); t = np.arange(n) / SR
        rush = X.sweep_bp(n, 220, 1100, 1.4, 1.5) * (t / dur) ** 2.2 + bp(noise(n), 260, 6) * (t / dur) ** 1.5 * 0.5
        ev_put(dict(e, F=e['F'] - dur), rush * edge_env(n, 0.3, 0.01) * 0.6, 0.5, slow=False)
        # …and the station spits the gumball out: a puff of air and a plastic knock
        ev_put(e, hp(X.burst(0.25, 0.05, 300, 5000), 400) * 0.6 + X.plastic(900, 0.8) + X.thud(170, 0.3, 0.5), 0.75)
    elif k == 'flap_clack':
        ev_put(e, X.steel(1900, 0.35, 0.4 * a + 0.1) + X.plastic(1400, 0.4 * a), 0.5)
    elif k == 'cradle_clack':
        # a Newton's cradle: steel on steel, the clack that rings for a moment
        x = X.steel(3700 * (1 + 0.004 * rng.standard_normal()), 0.18, 1.0) + X.burst(0.012, 0.0008, 3000, 16000) * 0.6
        ev_put(e, x * (0.15 + 0.85 * a), 0.75)
    elif k == 'gumball_bounce':
        ev_put(e, X.plastic(1500, 0.7), 0.6)
    elif k == 'gumball_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        x = bp(noise(n), 1100, 1.2) * 0.22 * np.linspace(1, 0.3, n)
        ev_put(e, x * edge_env(n, 0.02, 0.1), 0.4)
    elif k == 'donut_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        x = lp(noise(n), 260, 2) * 0.6 + bp(noise(n), 500, 1.5) * 0.15
        ev_put(e, x * edge_env(n, 0.05, 0.05), 0.45)
        if 'curl' in e:                          # it leans and curls in: its edge scrubs the desk
            ev_put(dict(e, F=e['curl']), lp(X.burst(0.35, 0.12, 100, 1500), 900) * 0.5, 0.4)
    elif k == 'donut_step':
        ev_put(e, X.thud(150, 0.4, 0.7), 0.6)
    elif k == 'donut_curl':
        ev_put(e, lp(X.burst(0.25, 0.08, 100, 1500), 900) * 0.5, 0.4)
    elif k == 'donut_spin_on':
        # spinning like a coin on the button: its wobble rises to a buzz (hz: the wobble's rate)
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        hz = np.array(e.get('hz', [[e['F'], 4.0], [off['F'], 40.0]]), dtype=float)
        r = np.interp(e['F'] + np.arange(n) / SR, hz[:, 0], np.abs(hz[:, 1]))
        ph = np.cumsum(r) / SR
        hits = np.zeros(n); hits[1:] = np.diff(np.floor(ph)) > 0
        knock = lp(X.thud(210, 0.12, 1.0), 1800)[:int(0.05 * SR)]
        x = np.convolve(hits, knock)[:n] * (0.4 + 0.6 * np.linspace(0, 1, n)) + bp(noise(n), 400, 1.0) * 0.05
        ev_put(e, x * edge_env(n, 0.05, 0.005), 0.6)
    elif k == 'donut_slap':
        ev_put(e, X.thud(170, 0.3, 0.8) + lp(X.burst(0.08, 0.02, 200, 3000), 2000) * 0.5, 0.7)
    elif k == 'button_press':
        ev_put(e, X.plastic(950, 1.2) + X.thud(110, 0.5, 0.7) + X.steel(1300, 0.2, 0.2), 1.0)
    elif k == 'auto_seq_start':
        # AUTO SEQUENCE START: the consoles' chime, twice
        for r in range(2):
            for j, m in enumerate([76, 81, 88]):
                put('lcc', X.beep(score3.mf(m), 0.11, 0.6), e['F'] + r * 0.55 + j * 0.12, 0.10, -0.2 + 0.2 * j)
    elif k == 'countdown_beep':
        # a beep each time the clock's digit turns (not on the press itself: the chime has that), and the long
        # tone at T−0, when the clamps let go; out at the pad it is the launch loop on the loudspeakers
        bpress = first.get('button_press')
        if bpress and abs(e['F'] - bpress['F']) < 0.1:
            return
        beeps = [(e['F'], X.beep(1250, 0.1, 0.8))]
        if e.get('T', 1) == 0 and lift:
            beeps.append((lift['F'], X.beep(1875, 0.6, 0.8)))
        for Fb, x in beeps:
            if place_at(Fb) == 'lcc':
                put('lcc', x, Fb, 0.10, 0.3)
            else:
                y = bp(x, 1500, 1.2)
                put('pad', mix((0, y), (0.34, y * 0.35), (0.77, y * 0.12)), Fb, 0.06, -0.15)


def pad(e):
    k = e['kind']
    if k == 'arm_swing_on':
        off = span_of(e); dur = max(0.5, off['F'] - e['F']); n = int(dur * SR)
        x = hp(noise(n), 1500) * 0.15 * edge_env(n, 0.3, 0.6) + X.whoosh(dur, 150, 400, 1.0, 0.5)
        ev_put(e, x, 0.4, d0=60.0)


# the rocket, heard: one roar at the engine, read by every shot at its own distance (sound takes its time)
ign = first.get('ignition'); lift = first.get('liftoff')


def launch_roar():
    if not ign:
        return
    F0 = ign['F']; rise = ign.get('rise', 3.0)
    p = np.array(ign.get('p', [0, 0, 0]), dtype=float)
    dur = DUR - F0
    n = int(dur * SR)
    t = np.arange(n) / SR
    thr = np.clip(t / rise, 0, 1) ** 1.5
    src = X.engine(dur, 1.0, 1.2) * thr
    # the ignition itself: a deep WHUMP as the engines light
    wh = X.thud(38, 3.0, 2.5); m = min(len(wh), n); src[:m] += wh[:m]
    if lift:                                     # the clamps let go
        i = int((lift['F'] - F0) * SR)
        b = X.thud(45, 2.0, 2.0); src[i:i + len(b)] += b[:n - i]
    # the house shaking (the picture's rumble, as the cues give it)
    rb = next((f for f in EV if f['kind'] == 'rumble_on' and f['loc'] == 'kitchen' and f['F'] < 62 and 'env' in f), None)
    rumb = np.array(rb['env'], dtype=float) if rb else None
    # each shot hears it from where its camera is: delay (343 m/s), level, the air's high-cut; indoors through glass
    for place in ('pad', 'kitchen', 'garden', 'lcc'):
        out = np.zeros(NS); env = np.zeros(NS)
        for l in LOCS:
            if l['name'] != place or l['f1'] <= F0 or (place != 'pad' and l['f0'] > 62):
                continue
            for s in SHOTS:
                a0, a1 = max(l['f0'], s['f0'], F0), min(l['f1'], s['f1'])
                if a1 <= a0:
                    continue
                c = cam_at((a0 + a1) / 2)
                Fm = (a0 + a1) / 2
                climb = max(0.0, Fm - (lift['F'] if lift else F0))
                rocket = p + np.array([0.0, 6.0 * climb ** 2, 0.0])
                dist = float(np.linalg.norm(rocket - c[4:7]))
                delay = dist / 343.0
                g = 1.0 / (1 + dist / 400.0)
                fc = 16000 / (1 + dist / 900.0)
                if place in ('kitchen', 'lcc'):
                    fc = min(fc, 700.0); g *= 0.6
                i0_, i1_ = int(a0 * SR), int(a1 * SR)
                j = np.arange(i0_, i1_) - int((F0 + delay) * SR)
                ok = (j >= 0) & (j < n)
                seg = np.zeros(i1_ - i0_); seg[ok] = src[j[ok]]
                if place == 'kitchen' and rumb is not None:   # it swells as the house starts to shake
                    seg *= 0.35 + 0.65 * np.interp(np.arange(i0_, i1_) / SR, rumb[:, 0], rumb[:, 1])
                out[i0_:i1_] = lp(seg, max(fc, 300)) * g
                env[i0_:i1_] = 1
        if not env.any():
            continue
        k = np.ones(int(0.015 * SR)) / int(0.015 * SR)
        out *= np.convolve(env, k, mode='same')
        gain = {'pad': 0.9, 'kitchen': 1.2, 'garden': 0.6, 'lcc': 0.5}[place]
        BUS[place] += np.stack([out, np.roll(out, 23)]) * gain


def chatter(e):
    """the cup chattering on its saucer while the roar shakes the house (env: the rumble's level at 10 Hz)"""
    off = span_of(e)
    envp = np.array(e.get('env', [[e['F'], 1.0], [off['F'], 1.0]]), dtype=float)
    tk = e['F']
    while tk < off['F']:
        lv = float(np.interp(tk, envp[:, 0], envp[:, 1]))
        if lv > 0.05:
            put('kitchen', X.porcelain(rng.uniform(3600, 4400), 0.25, lv), tk, 0.05, 0.1)
        tk += rng.exponential(1 / (8 + 30 * lv))


def space(e):
    k = e['kind']; a = e.get('a', 1.0); place = e['loc']
    if k == 'ship_engine_on':
        off = span_of(e); dur = off['F'] - e['F'] + off.get('fade', 0.5); n = int(dur * SR)
        rise = 0.02 if e.get('cut') else e.get('rise', 1.0)   # (over a cut it is already running)
        tq = np.arange(n) / SR
        env = np.clip(tq / max(rise, 0.1), 0, 1) * np.clip(1 - (tq - (off['F'] - e['F'])) / max(off.get('fade', 0.5), 0.05), 0, 1)
        if 'env' in e:                           # the throttle, as the cues give it
            ev_ = np.array(e['env'], dtype=float)
            env *= np.interp(e['F'] + tq, ev_[:, 0], ev_[:, 1])
        else:                                    # the throttle-up near the ground
            th = first.get('ship_throttle_up')
            if th:
                env *= 0.75 + 0.25 * np.clip((tq - (th['F'] - e['F'])) / max(th.get('dur', 1.0), 0.1), 0, 1)
        x = felt(X.engine(dur, 1.0, 0.3), 220) * env
        put(place, x, e['F'], 0.22, 0.0)
    elif k == 'legs_deploy_on':
        off = span_of(e); dur = max(0.3, off['F'] - e['F']); n = int(dur * SR)
        whine = X.tone(np.linspace(180, 260, n), edge_env(n, 0.1, 0.1)) * 0.3
        put(place, felt(mix((0, whine), (0, X.thud(90, 0.4, 0.3))), 600), e['F'], 0.25, 0.0)
    elif k == 'legs_deploy_off':
        put(place, felt(X.thud(80, 0.5, 0.6), 500), e['F'], 0.3, 0.0)
    elif k == 'touchdown':
        put(place, felt(X.thud(42, 2.0, 1.0) + X.thud(70, 1.0, 0.6)), e['F'], 0.5, 0.0)
    elif k == 'hatch_open':
        dur = e.get('dur', 0.5); n = int(dur * SR)
        m = X.tone(np.linspace(120, 170, n), edge_env(n, 0.05, 0.05)) * 0.4
        x = mix((0, m), (dur, X.thud(110, 0.4, 0.7)))
        ev_put(e, felt(x, 500), 0.5)
    elif k == 'ball_pop':
        ev_put(e, felt(X.thud(160, 0.4, 0.9) + X.plastic(700, 0.6), 650), 0.6)
    elif k == 'golf_bounce':                    # a muffled thup in the dust
        ev_put(e, felt(X.thud(150, 0.35, 1.0) + X.golf_click(0.9) * 0.5, 900) * (0.3 + 0.7 * a), 1.0)
    elif k == 'slate_tap':
        ev_put(e, felt(X.wood(900, 0.4, 1.0), 700), 0.45)
    elif k == 'slate_clack':
        h = e.get('h', 0.2)
        ev_put(e, felt(X.wood(700 * (0.25 / max(h, 0.05)) ** 0.5, 0.8, 1.0) + X.thud(120, 0.5, 0.5 * a), 600) * (0.4 + 0.6 * a), 0.6)
    elif k == 'plank_hit':
        ev_put(e, felt(X.thud(70, 1.2, 1.0) + X.wood(260, 1.0, 0.7)), 0.55)
    elif k == 'plank_bounce':
        ev_put(e, felt(X.thud(65, 0.8, 0.7) + X.wood(240, 0.6, 0.4)) * (0.3 + 0.7 * a), 0.6)
    elif k == 'plank_fling':
        ev_put(e, felt(X.thud(55, 1.0, 0.9) + X.wood(200, 0.8, 0.6)), 0.5)
    elif k == 'hammer_land':
        ev_put(e, felt(X.thud(60, 1.0, 1.0) + X.steel(400, 0.5, 0.3)), 0.75)
    elif k == 'feather_land':
        pass                                     # the feather lands in silence, at the same instant: that is the point
    elif k == 'latch_release':
        ev_put(e, felt(X.steel(1200, 0.3, 0.6) + X.thud(140, 0.3, 0.5), 700), 0.55)
    elif k == 'club_drive':
        ev_put(e, felt(X.golf_click(1.0) * 1.5 + X.thud(120, 0.5, 1.0) + X.steel(900, 0.6, 0.4), 900), 0.9)
    elif k == 'tee_land':
        sl = e.get('slide', 0.0); n = int(sl * SR)
        x = X.plastic(900, 0.5)
        if n > 0:                                # and slides on the dust
            x = x + bp(noise(n), 600, 1.0) * 0.3 * np.linspace(1, 0, n) ** 1.5
        ev_put(e, felt(x, 700), 0.35)
    elif k == 'bungee_stop':
        t = tt(0.6)
        tw = X.tone(95 * (1 + 0.2 * np.exp(-t / 0.08)), np.exp(-t / 0.2))
        ev_put(e, felt(tw + X.thud(90, 0.4, 0.5), 500), 0.55)


def ending(e):
    k = e['kind']; a = e.get('a', 1.0)
    if k == 'meteor_on':
        off = span_of(e)
        cool = first.get('meteor_cool')
        dur = off['F'] - e['F']; n = int(dur * SR)
        t0 = e.get('t0', e['F'])
        # out of the sky: the rush of air rising to a scream, a falling whistle as it slows and cools — and BONK
        x = X.whistle_fall(dur, 3400, 1100, 1.0)
        tq = np.arange(n) / SR
        hot = np.ones(n) if not cool else np.clip(1 - (tq - (cool['F'] - e['F'])) / 0.6, 0.25, 1)
        roar = X.sweep_bp(n, 900, 2500, 0.8) * hot * np.minimum(1, tq / 0.3) * 0.6
        burn = np.ones(n) if not cool else np.clip(1 - (tq - (cool['F'] - e['F'])) / 0.4, 0, 1)
        crack = hp((rng.uniform(size=n) < 0.002 * burn).astype(float) * noise(n), 1500) * 0.8   # (only while it burns)
        y = (x + roar + crack) * np.minimum(1, tq / (0.02 if e.get('cut') else 0.4)) * edge_env(n, 0.01, 0.006)
        put('garden', y, e['F'], 0.55, 0.0)
    elif k == 'golf_bonk':
        ev_put(e, X.ceramic_bonk(760, 1.0) * 1.1 + X.golf_click(0.6), 0.8, d0=2.5)
    elif k == 'gnome_rock':
        ev_put(e, X.ceramic_bonk(430, 0.25 * a + 0.05) * 0.7 + X.thud(140, 0.3, 0.25 * a), 0.6)
    elif k == 'golf_window':
        ev_put(e, X.whoosh(0.5, 700, 2400, 1.3, 0.9), 0.6, d0=1.5)
    elif k == 'golf_spoon':
        ev_put(e, X.golf_click(1.0) + X.steel(3150, 1.2, 0.8), 0.8)
    elif k == 'teaspoon_clink':
        ev_put(e, X.steel(3150, 1.0, 0.6) + X.porcelain(4200, 0.8, 0.5), 0.75)
    elif k == 'teaspoon_rattle':
        ev_put(e, X.porcelain(4200 * (1 + 0.01 * e.get('i', 1)), 0.4, 0.25 + 0.4 * a) + X.steel(3150, 0.3, 0.15 * a), 0.55)
    elif k == 'cube_flick':
        ev_put(e, X.whoosh(0.25, 1500, 3500, 1.5, 0.25) + X.plastic(2600, 0.25), 0.5)
    elif k == 'golf_land':
        ev_put(e, X.golf_click(1.0) * 0.8 + X.wood(700, 0.4, 0.8) * 0.6, 0.85)
    elif k == 'golf_roll_on':
        off = span_of(e); dur = off['F'] - e['F']; n = int(dur * SR)
        sp = np.linspace(1.2, 0.0, n) ** 0.8
        x = (bp(noise(n), 900, 1.0) * 0.3 + lp(noise(n), 250) * 0.2) * sp
        ev_put(e, x * edge_env(n, 0.01, 0.1), 0.45)
    elif k == 'plop':
        x = slowed(X.bubble(650, 1.0), rate_of(e)) * 1.2
        gg, pan, _ = where(e)
        put('kitchen', x, e['F'], 0.75 * gg, pan)
        sp2 = lp(noise(int(1.5 * SR)), 1800) * np.exp(-np.arange(int(1.5 * SR)) / SR / 0.35)
        put('kitchen', sp2, e['F'] + 0.05, 0.12 * gg, pan)
    elif k == 'alarm2_on':
        # 7:02 — it rings as the picture rings (17 strokes a second); out at the window, with the Moon, the spring
        # runs down: the hammer slows, a last few strokes, and the morning is quiet again
        Fd = moon_shot['f0']                     # the run-down starts at the cut to the Moon
        tk = e['F']; j = 0
        while True:
            u = max(0.0, (tk - Fd) / 2.2)
            if u >= 1:
                break
            rate = 17 * (1 - u ** 1.6) + 1.0
            ff = 2350 if j % 2 == 0 else 2350 * 1.06
            x = X.modal([(ff, 0.4, 0.5), (ff * 2.32, 0.2, 0.25), (ff * 0.71, 0.15, 0.3), (ff * 3.9, 0.08, 0.08)], 1.2)
            amp = (0.85 + 0.15 * rng.uniform()) * (1 - 0.5 * u ** 2)
            gg, pan, _ = where(e, F=tk)
            put('kitchen', x, tk, 0.4 * amp * gg, pan)
            tk += 1 / rate; j += 1


moon_shot = next((s for s in SHOTS if s['name'] == 'moon' and s['set'] == 'surface'), {'f0': 111.7, 'f1': 115.9})
HANDLERS = {}
for k in ['alarm_on', 'clock_nudge', 'domino_click', 'domino_book', 'book_thud', 'book_spoon', 'spoon_slap', 'ball_launch',
          'ball_window', 'ball_bounce', 'gnome_bonk', 'ball_roll_on', 'putt_drop', 'book_land', 'putt_bounce']:
    HANDLERS[k] = kitchen_garden
for k in ['return_roll_on', 'return_clunk', 'rail_roll_on', 'bowling_thud', 'bowling_roll_on', 'pin_strike', 'pin_clatter',
          'pin_fall', 'ball_pit', 'pin_teeter_on', 'score_strike']:
    HANDLERS[k] = bowling
for k in ['crank_ratchet', 'flap_rattle_on', 'flap_rattle', 'gumball_rock_on', 'spoon_recoil', 'gumball_out', 'gumball_drop', 'gumball_spoon_on', 'gumball_clink', 'condiment_clink',
          'turner_snap', 'pancake_flip', 'spoon_flick', 'pancake_slap', 'tube_in', 'lid_clack', 'tube_whoosh']:
    HANDLERS[k] = diner
for k in ['tube_pop', 'tube_arrive', 'cradle_clack', 'donut_roll_on', 'donut_step', 'donut_curl', 'donut_spin_on', 'donut_slap',
          'button_press', 'auto_seq_start', 'countdown_beep']:
    HANDLERS[k] = lcc
for k in ['arm_swing_on']:
    HANDLERS[k] = pad
for k in ['ship_engine_on', 'legs_deploy_on', 'legs_deploy_off', 'touchdown', 'hatch_open', 'ball_pop', 'slate_tap', 'slate_clack',
          'plank_hit', 'plank_bounce', 'plank_fling', 'hammer_land', 'feather_land', 'latch_release', 'club_drive', 'tee_land', 'bungee_stop']:
    HANDLERS[k] = space
for k in ['meteor_on', 'golf_bonk', 'golf_window', 'golf_spoon', 'teaspoon_clink', 'teaspoon_rattle', 'cube_flick', 'golf_land',
          'plop', 'alarm2_on']:
    HANDLERS[k] = ending
# kinds shared by places: by where they are
SHARED = {'cup_chatter_on': chatter,
          'gnome_rock': lambda e: (ending if e['F'] > 60 else kitchen_garden)(e),
          'spoon_rattle': lambda e: (diner if e['loc'] == 'diner' else kitchen_garden)(e),
          'flap_clack': lambda e: (lcc if e['loc'] == 'lcc' else diner)(e),
          'gumball_bounce': lambda e: (lcc if e['loc'] == 'lcc' else diner)(e),
          'gumball_roll_on': lambda e: (lcc if e['loc'] == 'lcc' else diner)(e),
          'golf_bounce': lambda e: (space if e['loc'] in ('moon', 'orbit') else ending)(e),
          'golf_roll_on': lambda e: (None if e['loc'] in ('moon', 'orbit') else ending(e))}
SILENT = {'meteor_cool', 'meteor_off', 'title_on', 'title_off', 'ship_throttle_up', 'ship_engine_off', 'ignition', 'liftoff',
          'launch_roar_on', 'launch_roar_off', 'rumble_on', 'rumble_off', 'cup_chatter_on', 'cup_chatter_off', 'alarm_off',
          'alarm2_off', 'arm_swing_off', 'donut_spin_off', 'donut_roll_off', 'gumball_rock_off', 'gumball_spoon_off'}
# heard only where the picture is (a sound in the garden while we are in the kitchen is not in the film) — except
# the countdown, which carries over the pad on the launch loop
EVERYWHERE = {'countdown_beep', 'auto_seq_start'}
skipped = []
unknown = {}
for e in EV:
    k = e['kind']
    if k not in EVERYWHERE and not k.endswith('_off') and k not in SILENT and \
            e['loc'] not in (place_at(e['F'] - 0.04), place_at(e['F'] + 0.04)):
        skipped.append((round(e['F'], 2), k, e['loc']))
        continue
    if k in SHARED:
        SHARED[k](e)
    elif k in HANDLERS:
        HANDLERS[k](e)
    elif k.endswith('_off') or k in SILENT:
        continue
    else:
        unknown[k] = unknown.get(k, 0) + 1
if unknown:
    print('no sound for:', unknown)
if skipped:
    print('not where the picture is (left out):', skipped)
launch_roar()

# ── the rooms' own life ──
def loc_spans(name, act=None):
    return [(l['f0'], l['f1']) for l in LOCS if l['name'] == name and (act is None or l['act'] == act)]


def bed(place, F0, F1, y, g=1.0, fade=0.012):
    n = int((F1 - F0) * SR)
    if n <= 0:
        return
    y = y[:, :n] if y.ndim == 2 else np.stack([y[:n], np.roll(y[:n], 977)])
    y = y * edge_env(n, fade, fade)
    put_st(place, y, F0, g)


def st_noise(n, fn):
    return np.stack([fn(n), fn(n)])


for (a0, a1) in loc_spans('kitchen'):
    n = int((a1 - a0) * SR) + 1
    bed('kitchen', a0, a1, st_noise(n, lambda m: lp(noise(m), 260) * 0.02))
for (a0, a1) in loc_spans('garden') + loc_spans('pad'):
    n = int((a1 - a0) * SR) + 1
    place = 'garden' if (a0, a1) in loc_spans('garden') else 'pad'
    bed(place, a0, a1, np.stack([X.wind(n, 0.25), X.wind(n, 0.25)[::-1]]), 0.8 if place == 'garden' else 1.2)
for (a0, a1) in loc_spans('bowling'):
    n = int((a1 - a0) * SR) + 1
    bed('bowling', a0, a1, np.stack([X.hall_tone(n / SR, 45, 0.25), X.hall_tone(n / SR, 45, 0.25)]))
    bed('bowling', a0, a1, np.stack([X.babble(n / SR, 10, 0.5), X.babble(n / SR, 10, 0.5)]))
    # other lanes: a ball rolling far off, a crash of pins
    tk = a0 + rng.uniform(0.3, 1.5)
    while tk < a1 - 1:
        m = int(2.4 * SR); sp = np.full(m, 6.5)
        r = lp(X.roll(sp, 55, 1.0, holes=True), 700) * edge_env(m, 0.3, 0.1)
        crash = lp(sum(X.wood(800 + 200 * rng.standard_normal(), 0.8, 1.0)[:int(0.8 * SR)] * rng.uniform(0.3, 1.0)
                       for _ in range(6)), 2500)
        pan = float(rng.uniform(-0.8, 0.8))
        put('bowling', r, tk, 0.05, pan)
        put('bowling', crash, tk + 2.3, 0.07, pan)
        tk += rng.uniform(3.0, 5.5)
for (a0, a1) in loc_spans('diner'):
    n = int((a1 - a0) * SR) + 1
    bed('diner', a0, a1, np.stack([X.fridge_hum(n / SR, 0.05), X.fridge_hum(n / SR, 0.05)]))
    bed('diner', a0, a1, np.stack([X.sizzle(n / SR, 0.25), X.sizzle(n / SR, 0.25)]))
    bed('diner', a0, a1, np.stack([X.babble(n / SR, 8, 0.6), X.babble(n / SR, 8, 0.6)]))
    tk = a0 + rng.uniform(0.5, 1.5)
    while tk < a1 - 0.5:                          # cutlery, a cup on a saucer
        x = X.steel(rng.uniform(2500, 4200), 0.5, 0.4) if rng.uniform() < 0.6 else X.porcelain(rng.uniform(2200, 3600), 0.6, 0.4)
        put('diner', x, tk, 0.06, float(rng.uniform(-0.8, 0.8)))
        tk += rng.exponential(1.1)
for (a0, a1) in loc_spans('lcc'):
    n = int((a1 - a0) * SR) + 1
    bed('lcc', a0, a1, np.stack([X.fans(n / SR, 0.12), X.fans(n / SR, 0.12)]))
    tk = a0 + rng.uniform(0.2, 1.0)
    while tk < a1 - 0.3:                          # consoles chirping, a radio channel keyed now and then
        if rng.uniform() < 0.75:
            put('lcc', X.beep(rng.choice([880, 1320, 1760, 2093]), rng.uniform(0.04, 0.09), 0.5), tk, 0.025, float(rng.uniform(-0.8, 0.8)))
        else:
            put('lcc', X.quindar(True, 0.5), tk, 0.03, -0.5)
            put('lcc', X.squelch(rng.uniform(0.5, 1.1), 1.0), tk + 0.25, 0.035, -0.5)
        tk += rng.exponential(0.8)
# the kitchen clock ticks (before the alarm, and in the quiet after the plop)
al = first.get('alarm_on'); al2 = first.get('alarm2_on'); plop = first.get('plop')
for a0, a1 in ([(0.3, al['F'])] if al else []) + ([(plop['F'] + 1.5, al2['F'])] if plop and al2 else []):
    tk = a0
    while tk < a1 - 0.05:
        if any(l0 <= tk < l1 for (l0, l1) in loc_spans('kitchen')):
            put('kitchen', X.tick(1.0), tk, 0.08, -0.3)
        tk += 0.5
# birds: the garden, and through the kitchen window
for place, dens, g in [('garden', 1.2, 0.06), ('kitchen', 0.35, 0.06), ('pad', 0.5, 0.03)]:
    for (a0, a1) in loc_spans(place):
        tk = a0 + rng.exponential(1 / dens)
        while tk < a1 - 0.6:
            if place != 'pad' or not ign or tk < ign['F']:
                put(place, X.chirp_bird(1.0), tk, g * rng.uniform(0.5, 1.0), float(rng.uniform(-0.7, 0.7)))
            tk += rng.exponential(1 / dens)
# the rocket on the pad before ignition: venting
if ign:
    for (a0, a1) in loc_spans('pad'):
        if a0 < ign['F']:
            b1 = min(a1, ign['F'] + 1.0)
            n = int((b1 - a0) * SR)
            put('pad', X.vent_hiss(n / SR, 1.0) * edge_env(n, 0.01, 0.8), a0, 0.12, 0.2)

# ── the score ──
def anchor(kind, default):
    e = first.get(kind)
    return e['F'] if e else default


bonk2 = next((s for s in SHOTS if s['name'] == 'bonk2'), {'f0': 95.45})
A = {'liftoff': anchor('liftoff', 52.2), 'touchdown': anchor('touchdown', 70.0), 'quiet': bonk2['f0'], 'bonk': anchor('golf_bonk', 96.2),
     'window': anchor('golf_window', 97.67), 'hit': anchor('golf_spoon', 98.36), 'plop': anchor('plop', 100.98),
     'ring2': anchor('alarm2_on', 108.6), 'moon_shot': moon_shot['f0'], 'fade_end': moon_shot['f1'], 'title': anchor('title_on', 116.2)}
print('anchors', {k: round(v, 3) for k, v in A.items()})
sc, SECS = score3.render(A)
for k, s in SECS.items():
    print(f'  {k:8s} {s.F0:7.2f}–{s.F1:7.2f}  {s.bars} bars  {s.bpm:5.1f} bpm')


# ── rooms and mix ──
def ir(rt60, pre=0.01, lp_end=2500, early=None):
    n = int((rt60 * 1.2 + pre) * SR); t = np.arange(n) / SR
    out = np.zeros((2, n))
    for c in range(2):
        x = rng.standard_normal(n) * np.exp(-6.9 * t / rt60)
        hi = hp(x, 3000) * np.exp(-t / (rt60 * 0.25))
        x = lp(x, lp_end) + hi * 0.3
        x[:int(pre * SR)] = 0
        if early:
            for dt, a in early:
                x[int(dt * SR)] += a * (1 if c == 0 else 0.8)
        out[c] = x / np.sqrt(np.sum(x ** 2))
    return out


def reverb(bus, h, wet, dry=1.0):
    if wet <= 0:
        return bus
    y = np.zeros_like(bus)
    for c in range(2):
        y[c] = signal.fftconvolve(bus[c], h[c])[:bus.shape[1]]
    return bus * dry + y * wet


ROOMS = {
    'kitchen': (ir(0.5, 0.004, 3500, early=[(0.006, 0.5), (0.011, 0.35), (0.017, 0.25)]), 0.30),
    'garden': (ir(0.9, 0.012, 2500, early=[(0.018, 0.35)]), 0.12),
    'bowling': (ir(1.9, 0.02, 3200, early=[(0.021, 0.3), (0.034, 0.22)]), 0.38),
    'diner': (ir(0.75, 0.006, 3200, early=[(0.008, 0.4), (0.015, 0.25)]), 0.25),
    'lcc': (ir(0.95, 0.008, 3000, early=[(0.012, 0.35), (0.02, 0.2)]), 0.25),
    'pad': (ir(2.6, 0.06, 1500), 0.25),
    'orbit': (None, 0.0),
    'descent': (None, 0.0),
    'moon': (None, 0.0),
}
stems = {}
for k, (h, w) in ROOMS.items():
    stems[k] = reverb(BUS[k], h, w) if h is not None else BUS[k]
# the score: strings, brass, theremin and harp in a hall; the rest in a smaller room
hall = ir(2.8, 0.025, 4500)
room = ir(0.8, 0.008, 4000)
mus = np.zeros((2, NS))
MUS_G = {'cel': 0.9, 'bass': 1.0, 'drums': 0.8, 'synth': 0.7, 'brass': 0.75, 'timp': 0.9, 'str': 0.8, 'ther': 0.8, 'harp': 0.8}
for k, b in sc.bus.items():
    n = min(NS, b.shape[1])
    bb = np.zeros((2, NS)); bb[:, :n] = b[:, :n]
    if k in ('str', 'brass', 'ther', 'harp', 'cel', 'timp'):
        bb = reverb(bb, hall, 0.45 if k != 'timp' else 0.3)
    else:
        bb = reverb(bb, room, 0.2)
    mus += bb * MUS_G.get(k, 1.0)
stems['mus'] = mus


def ride(pts):
    """fader automation: [(t, dB)] breakpoints → gain per sample"""
    tp, db = zip(*pts)
    return 10 ** (np.interp(T, tp, db) / 20)


# the re-recording mixer's faders (dB)
AUTO = {
    'kitchen': [(0, 14), (4.95, 14), (5.05, -2), (120, -2)],    # the quiet morning, close up; then the alarm
    'garden': [(0, 0), (120, 0)],
    'bowling': [(0, -6), (120, -6)],
    'diner': [(0, -1), (120, -1)],
    'lcc': [(0, 0), (120, 0)],
    'pad': [(0, -3), (53.2, -3), (54.6, -6), (120, -6)],        # the roar gives way to the fanfare
    'orbit': [(0, 2), (120, 2)],
    'descent': [(0, 2), (120, 2)],
    'moon': [(0, 5), (120, 5)],
    'mus': [(0, 2), (20.4, 2), (20.8, 1), (38.7, 1), (39.1, 2), (75.0, 2), (76.5, -1), (94.3, -1), (94.5, 2), (120, 2)],
    # (a little under the bowling alley and the diner, and under the Moon's dream, so the launch stands out)
}
for k in stems:
    stems[k] = stems[k] * ride(AUTO.get(k, [(0, 0), (120, 0)]))
# the score makes room for the effects: a slow side-chain from all of them together (−4 dB at most)
fx = sum(stems[k] for k in PLACES)
lev = maximum_filter1d(np.abs(fx).max(axis=0), size=int(0.03 * SR))
lev = lp(lev, 6, 1)
duck = 1 / (1 + np.clip((lev - 0.08) / 0.4, 0, 0.6))
stems['mus'] = stems['mus'] * duck
mix_ = fx + stems['mus']
if len(sys.argv) > 3:
    rep = {}
    for k, v in stems.items():
        m = v[0, :int(DUR * SR)]
        rep[k] = [float(20 * np.log10(np.sqrt(np.mean(m[i:i + SR // 2] ** 2)) + 1e-9)) for i in range(0, len(m), SR // 2)]
    rep['duck'] = [float(20 * np.log10(duck[i:i + SR // 2].mean())) for i in range(0, int(DUR * SR), SR // 2)]
    json.dump(rep, open(sys.argv[3], 'w'))

# ── master ──
mix_ = np.stack([hp(mix_[0], 22), hp(mix_[1], 22)])[:, :int(DUR * SR)]
assert np.all(np.isfinite(mix_)), 'non-finite samples in the mix'


def _kw(y):
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], y, axis=1)
    return signal.lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=1)


def loudness(y):
    ms = (_kw(y) ** 2).sum(axis=0)
    c = np.concatenate([[0.0], np.cumsum(ms)]); b = int(0.4 * SR)
    z = np.array([(c[i + b] - c[i]) / b for i in range(0, len(ms) - b, b // 4)])
    lz = -0.691 + 10 * np.log10(z + 1e-20)
    z = z[lz > -70]
    rel = -0.691 + 10 * np.log10(z.mean()) - 10
    return -0.691 + 10 * np.log10(z[-0.691 + 10 * np.log10(z) > rel].mean())


I = loudness(mix_)
mix_ *= 10 ** ((-15.0 - I) / 20)
print('programme loudness %.1f LUFS -> -15.0' % I)
ceil = 10 ** (-1 / 20)
pk = np.max(np.abs(mix_), axis=0)
look = int(0.004 * SR)
env = maximum_filter1d(pk, size=2 * look + 1, origin=0)
g = np.minimum(1.0, ceil / np.maximum(env, 1e-9))
rel = np.exp(-1 / (0.12 * SR))
gs = np.empty_like(g); cur = 1.0
for i in range(0, len(g), 64):
    gm = g[i:i + 64].min()
    cur = gm if gm < cur else cur + (gm - cur) * (1 - rel ** 64)
    gs[i:i + 64] = min(cur, gm) if gm < cur else cur
mix_ *= gs
mix_ = np.clip(mix_, -ceil, ceil)
print('limiter: max reduction %.1f dB (at %.2f s), %.1f%% of samples reduced' % (-20 * np.log10(gs.min()), np.argmin(gs) / SR,
                                                                               100 * np.mean(gs < 0.999)))
red = -20 * np.log10(gs)
print('  most limited seconds:', sorted(((round(float(red[i * SR:(i + 1) * SR].max()), 1), i) for i in range(int(DUR))), reverse=True)[:8])
print('final loudness %.1f LUFS, peak %.2f dBFS' % (loudness(mix_), 20 * np.log10(np.abs(mix_).max())))
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix_.T * 32767).astype('<i2').tobytes())
print('wrote', OUT, f'{DUR:.1f} s')
