"""The film's sound: an original beat and every effect, made from numbers with numpy and scipy.
Times are frames at 24 a second; a beat is 12 frames (120 a minute).
run:  python3 film/audio/make_audio.py      writes film/out/sound.wav"""
import os, wave
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

SR, FPS, END = 48000, 24, 864
N = int(END / FPS * SR); rng = np.random.default_rng(4)
T = lambda s: np.arange(int(s * SR)) / SR
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
def band(x, lo=None, hi=None, order=2):
    kind, f = ("bandpass", [lo, hi]) if lo and hi else ("highpass", lo) if lo else ("lowpass", hi)
    return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x)
noise = lambda s: rng.standard_normal(int(s * SR))
def put(buf, f, x, g=1.0, pan=0.0):
    i = int(f / FPS * SR); x = x[:max(0, N - i)]
    buf[i:i + len(x), 0] += x * g * np.sqrt((1 - pan) / 2) * 1.414; buf[i:i + len(x), 1] += x * g * np.sqrt((1 + pan) / 2) * 1.414
soft = lambda x, n=240: x * np.minimum(1, np.minimum(np.arange(len(x)) / n, np.arange(len(x))[::-1] / n))
def saw(f, t, n=14): return sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, n) if f * k < 16000) * .6
def square(f, t): return sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 26, 2) if f * k < 15000)

# ---- drums
def kick(): t = T(.34); return np.tanh(1.7 * np.sin(2 * np.pi * (46 * t + 5.2 * (1 - np.exp(-t * 34)))) * np.exp(-t * 9.5)) + band(noise(.34), 2500) * np.exp(-t * 260) * .25
def snare(): t = T(.22); return band(noise(.22), 900, 9000) * np.exp(-t * 21) * .8 + np.sin(2 * np.pi * (185 * t + 1.6 * (1 - np.exp(-t * 60)))) * np.exp(-t * 24) * .7
def clap(): t = T(.2); e = sum((t >= d) * np.exp(-np.maximum(0, t - d) * 60) for d in (0, .011, .022)) + np.exp(-t * 16) * .4; return band(noise(.2), 900, 5200) * e * .55
def hat(open_=False): s = .2 if open_ else .05; t = T(s); return band(noise(s), 7500) * np.exp(-t * (18 if open_ else 95)) * .55
def tom(n): t = T(.3); return np.sin(2 * np.pi * (hz(n) * t + 2.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 10)
# ---- instruments
def bass(n, s=.24): t = T(s); f = hz(n); return soft(np.tanh(2.2 * band(saw(f, t), hi=700) + .8 * np.sin(2 * np.pi * f * t)) * np.exp(-t * 3.4), 120) * .7
def stab(ns, s=.26): t = T(s); return soft(band(sum(saw(hz(n) * d, t) for n in ns for d in (.996, 1.004)), 220, 4200) * np.exp(-t * 9), 60) * .16
def pluck(n, s=.3): t = T(s); f = hz(n); return (np.sin(2 * np.pi * f * t + 2.6 * np.exp(-t * 16) * np.sin(4 * np.pi * f * t))) * np.exp(-t * 9) * .5
def chip(n, s=.13): t = T(s); return soft(square(hz(n), t) * np.exp(-t * 11), 60) * .3
def pad(ns, s): t = T(s); x = band(sum(saw(hz(n) * d, t, 9) for n in ns for d in (.997, 1.003)), hi=1500); return x * np.minimum(1, t * 3) * np.minimum(1, (s - t) * 3) * .09
def bell(n, s=1.4): t = T(s); f = hz(n); return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 6) + .25 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 14)) * np.exp(-t * 3.4) * .5
# ---- effects
def whoosh(s=.45, lo=300, hi=6000, up=True): # noise through a moving filter
    x = noise(s); n = 12; out = np.zeros_like(x); t = np.linspace(0, 1, len(x))
    for i in range(n): c = lo * (hi / lo) ** ((i + .5) / n); u = (i + .5) / n if up else 1 - (i + .5) / n; out += band(x, c * .8, min(20000, c * 1.25)) * np.exp(-((t - .12 - .76 * u) / .13) ** 2)
    return out * np.sin(np.pi * t) * 2.2
def thud(f=62, s=.42): t = T(s); return np.tanh(2 * np.sin(2 * np.pi * (f * t + 3 * (1 - np.exp(-t * 30)))) * np.exp(-t * 9)) + band(noise(s), hi=1400) * np.exp(-t * 34) * .9
def pop(f=520): t = T(.11); return np.sin(2 * np.pi * f * (t + t * t * 5)) * np.exp(-t * 40)
def key(): t = T(.035); return band(noise(.035), 1800, 6500) * np.exp(-t * 210) * .9 + np.sin(2 * np.pi * 320 * t) * np.exp(-t * 170) * .5
def click(): t = T(.06); return band(noise(.06), 1200, 8000) * np.exp(-t * 150) + np.sin(2 * np.pi * 900 * t) * np.exp(-t * 90) * .6
def ding(): return bell(88, .7) * .7 + np.pad(bell(95, .7), (int(.07 * SR), 0))[:int(.7 * SR)] * .6
def tickup(n): t = T(.16); return (square(hz(n), t) * (t < .05) + square(hz(n + 7), t) * (t >= .05)) * np.exp(-t * 14) * .3
def glitch(s=.42): t = T(s); f = np.repeat(rng.integers(3, 30, int(s * 40) + 1) * 55.0, SR // 40)[:len(t)]; return soft(np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * (rng.random(len(t) // 1200 + 1) > .3).repeat(1200)[:len(t)], 60) * .22
def scuttle(s=.6): t = T(s); return band(noise(s), 2600, 7000) * (np.sin(2 * np.pi * 15 * t) > .55) * .6
def hoof(p=0): t = T(.09); return np.sin(2 * np.pi * (240 + p) * t) * np.exp(-t * 60) * .8 + band(noise(.09), 500, 2500) * np.exp(-t * 90) * .5
def dig(s=.2): t = T(s); return band(noise(s), 350, 2300) * np.sin(np.pi * t / s) ** .6 * .5
def boing(): t = T(.3); return np.sin(2 * np.pi * np.cumsum(240 + 260 * np.exp(-t * 6) * np.sin(2 * np.pi * 11 * t) + 200 * t) / SR) * np.exp(-t * 9)
def gulp(n): t = T(.2); return np.sin(2 * np.pi * np.cumsum(hz(n) * (.6 + 5.5 * t)) / SR) * np.exp(-t * 15)
def riser(s): t = T(s); u = t / s; return (whoosh(s, 400, 9000) * .5 + np.sin(2 * np.pi * np.cumsum(110 * 2 ** (u * 2.6)) / SR) * .22) * u ** 1.6
def moo(s=.95, f0=118): # a small, friendly one: a buzz through three moving vowels
    t = T(s); u = t / s; f = f0 * (.86 + .34 * np.sin(np.pi * np.minimum(1, u * 1.25)) - .1 * u) * (1 + .012 * np.sin(2 * np.pi * 5.6 * t)); ph = 2 * np.pi * np.cumsum(f) / SR; src = sum(np.sin(ph * k) / k ** .8 for k in range(1, 30)); op = np.clip((u - .16) / .22, 0, 1) * np.clip((1 - u) / .25, 0, 1)
    m = band(src, 90, 330) * .9; a = band(src, 380, 800) * .9 + band(src, 900, 1300) * .35 + band(src, 2200, 2800) * .08
    return soft((m * (1 - .4 * op) + a * op) * np.minimum(1, t * 14) * np.minimum(1, (s - t) * 7), 400) * .34

mus, fx = np.zeros((N, 2)), np.zeros((N, 2)); B = 12
# A minor, F, C, G, two beats each
CH = [(45, (69, 72, 76)), (41, (69, 72, 77)), (48, (67, 72, 76)), (43, (67, 71, 74))]
chord = lambda b: CH[(b // 2) % 4]
for b in range(0, 63):
    f = b * B; root, tri = chord(b); part = "intro" if f < 48 else "one" if f < 240 else "pixel" if f < 408 else "pull" if f < 504 else "hold" if f < 528 else "party" if f < 576 else "learn" if f < 684 else "ox"
    if part == "intro":
        if f < 36: put(mus, f, hat(), .5); put(mus, f + 6, hat(), .3); put(mus, f, bass(root - 12, .2), .5)
        continue
    if part == "hold": # everything stops for the button
        put(mus, f, kick(), .5); continue
    heavy = part == "pull"
    if heavy: # half time: it's a heavy cart
        if b % 2 == 0: put(mus, f, kick(), 1.05); put(mus, f + 9, kick(), .5)
        else: put(mus, f, snare(), .75); put(mus, f, clap(), .5)
        for h, n in ((0, 0), (6, 0), (9, 3)): put(mus, f + h, bass(root - 12 + n, .34), .8)
        put(mus, f + 6, stab([n - 12 for n in tri]), .8)
    else:
        put(mus, f, kick(), .95)
        if b % 2: put(mus, f, snare(), .5); put(mus, f, clap(), .55)
        for h, n in ((0, 0), (3, 12), (6, 0), (9, 7)): put(mus, f + h, bass(root - 12 + n, .15), .62)
        put(mus, f + 6, hat(b % 4 == 3), .5, .25)
        for h in (0, 3, 9): put(mus, f + h, hat(), .28, -.2)
    if part == "one": put(mus, f + 6, stab(tri), .95, .15); put(mus, f + 9, stab(tri, .14), .45, -.15)
    if part == "pixel":
        for h, k in enumerate((0, 1, 2, 1)): put(mus, f + h * 3, chip(tri[k] + 12 * (1 + (b // 4) % 2)), .5, (-.5, .5)[h % 2])
    if part in ("party", "learn", "ox"):
        put(mus, f, stab([n + 0 for n in tri], .3), .8); put(mus, f + 6, stab(tri), .7)
        tune = [(76, 0), (79, 3), (81, 6), (79, 9)], [(77, 0), (76, 6)], [(72, 0), (74, 3), (76, 6), (79, 9)], [(74, 0), (71, 6)]
        for n, h in tune[(b // 2) % 4]: put(mus, f + h, pluck(n + (12 if part == "learn" and b % 2 else 0)), .62, .1)
    if part == "learn": put(mus, f, pad([n - 12 for n in tri], .55), 1.3)
for f, n in ((36, 50), (39, 47), (42, 45), (45, 40)): put(mus, f, tom(n), .55)
for f, n in ((234, 52), (237, 47), (400, 50), (403, 45), (570, 52), (573, 47)): put(mus, f, tom(n), .5)
for n in (45, 57, 60, 64, 69, 72, 76): put(mus, 756, bell(n, 4.2) if n > 60 else pad([n], 4.2) * 3, .34, (n % 5 - 2) / 5) # last chord
put(mus, 756, kick(), .9); put(mus, 756, thud(48, .7), .4)

E = [ # frame, sound, level, pan: each on the drawing where the thing is seen
    (2, whoosh(.4), .4, 0), (8, scuttle(.75), .35, -.3), (28, glitch(.45), .8, 0), (38, whoosh(.2, 600, 8000), .6, -.2), (40, thud(), 1, 0), (40, glitch(.2), .5, -.2), (48, thud(80, .25), .5, -.4),
    *[(44 + i * 2, pop(360 + 30 * i), .4, -.5 + i * .08) for i in range(5)], *[(56 + i * 2, pop(520 + 30 * i), .4, .3 + i * .08) for i in range(5)],
    (74, boing(), .55, .1), (78, moo(.7, 128), .8, .1), (86, scuttle(.4), .3, -.6), (94, whoosh(.42, 300, 7000), .9, 0),
    *[(108 + i * 2, pop(380 + 34 * i), .4, -.5) for i in range(4)], *[(118 + i * 2, pop(500 + 34 * i), .4, .5) for i in range(6)], *[(126 + i * 4, pop(620 + 70 * i), .5, (-.5, -.6, -.3, .5, .6)[i]) for i in range(5)],
    (132, whoosh(.5, 200, 2500), .4, 0), *[(143 + i * 1.75 + (i % 3) * .3, key(), .5 + (i % 4) * .07, .05) for i in range(17)], (172, click(), 1, .1), (176, whoosh(.3, 500, 7000), .6, 0), (180, pop(760), .6, 0), (190, pop(430), .6, -.1), (200, ding(), .32, 0), (212, whoosh(1.1, 150, 9000), 1, 0),
    (240, thud(52), .8, 0), (244, whoosh(.3, 2000, 9000, False), .3, 0),
    *[(252 + i * 2, chip(76 + (0, 3, 5, 7, 10, 12, 15, 17)[i]), .5, 0) for i in range(8)], *[(266 + i * 2, pop(300 + i * 60), .5, -.2) for i in range(4)],
    *[(246 + i * 7.5, hoof((i % 2) * 40), .42, .05) for i in range(21)], *[(244 + i * 15, dig(.34), .34, -.15) for i in range(11)],
    (272, dig(.15), .6, .2), (273, boing(), .4, .4), (288, dig(.15), .6, .3), (289, boing(), .4, .5), (296, whoosh(.3), .25, .5),
    (324, whoosh(.25, 800, 8000), .5, -.2), *[(330 + i * 12, tickup(72 + (0, 4, 7, 12, 16)[i]), .75, .3) for i in range(5)], (398, whoosh(.5, 200, 6000), .8, 0),
    *[(410 + i * 6.5, hoof((i % 2) * 40 - 30), .55, .2) for i in range(8)], *[(410 + i * 9, dig(.36), .3, -.4) for i in range(6)], (462, thud(48, .5), 1, 0), (466, thud(70, .3), .5, -.3), (472, pop(700), .7, .5), (482, moo(.6, 122), .6, .35), (500, whoosh(.35), .7, 0),
    *[(508 + i * 2, pop(300 + 40 * i), .4, -.4) for i in range(3)], (504, riser(1.0), .9, 0), (528, thud(44, .8), 1.3, 0), (528, click(), .9, 0), (529, bell(76), .5, -.2), (531, bell(81), .5, .2), (533, bell(88), .45, 0), (530, whoosh(.9, 1500, 11000, False), .5, 0),
    *[(538 + i, pop(500 + 50 * i), .35, .1 + i * .08) for i in range(6)], (544, boing(), .5, -.5), (548, moo(.8, 126), .7, -.4), (564, whoosh(.5, 300, 6000), .6, 0),
    *[(582 + i * 2, chip(69 + (0, 3, 7, 10, 12, 15, 19, 22)[i]), .45, 0) for i in range(8)], *[(f, whoosh(.45, 500, 5000), .28, p) for f, p in ((588, -.4), (612, .4), (636, -.4), (652, .4))],
    *[(f, gulp(n), .8, 0) for f, n in ((602, 57), (626, 60), (650, 64), (666, 69))], *[(f + 2, tickup(n), .8, 0) for f, n in ((602, 76), (626, 79), (650, 84), (666, 88))], (676, whoosh(.5, 200, 9000), 1, 0),
    (696, thud(50, .6), 1.2, -.3), (708, thud(46, .6), 1.2, .3), (720, thud(66, .4), .8, -.3), (720, boing(), .4, -.3), (726, moo(1.0, 116), 1.15, -.15), (744, whoosh(.5, 300, 6000, False), .7, 0),
    (758, pop(520), .5, 0), (764, whoosh(.25), .2, 0), (780, pop(640), .5, 0), (842, moo(.55, 132), .35, 0)]
for f, x, g, p in E: put(fx, f, x, g * .62, p)

# the music ducks for the big hits and stops dead for the button, then a small room and a limiter
duck = np.ones(N)
for f, d, s in ((40, .6, .25), (462, .5, .3), (528, .45, .45), (696, .5, .2), (708, .5, .2), (726, .35, .8)): i = int(f / FPS * SR); n = int(s * SR); duck[i:i + n] = np.minimum(duck[i:i + n], 1 - d * np.linspace(1, 0, n))
mix = mus * .62 * duck[:, None] + fx
room = np.stack([noise(.5), noise(.5)], 1) * np.exp(-T(.5) * 11)[:, None]
wet = np.stack([np.fft.irfft(np.fft.rfft(mix[:, c], 2 * N) * np.fft.rfft(room[:, c], 2 * N), 2 * N)[:N] for c in (0, 1)], 1)
mix = mix + sosfiltfilt(butter(1, [300, 6000], "bandpass", fs=SR, output="sos"), wet, axis=0) * .012
fade = np.ones(N); n = int(1.1 * SR); fade[-n:] = np.cos(np.linspace(0, np.pi / 2, n)) ** 1.5; mix *= fade[:, None]
mix = np.tanh(mix * .95 / np.percentile(np.abs(mix), 99.6)) * .84
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "out"); os.makedirs(out, exist_ok=True)
with wave.open(os.path.join(out, "sound.wav"), "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
print("film/out/sound.wav", round(N / SR, 2), "s")
