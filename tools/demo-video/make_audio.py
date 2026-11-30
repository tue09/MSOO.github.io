"""Synthesize the soundtrack for the MSOO demo video (original, procedurally generated).

    python3 make_audio.py out.wav

Music: calm F-major progression (pad + plucked arpeggio + soft bass + light shaker).
Sound design: cues locked to the animation timeline in demo.html. Loss bars are sonified
(bigger loss → lower note); the shared λ·∇L_total arrows all chime on the same note, and
the surrogate bars resolve onto an F-major triad as they become balanced.
"""
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
DUR = 91.0
N = int(SR * DUR)
rng = np.random.default_rng(7)

def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)

def t_axis(n):
    return np.arange(n) / SR

def add(bus, start, sig, pan=0.0):
    i = int(start * SR)
    if i >= N:
        return
    j = min(N, i + len(sig))
    sig = sig[: j - i]
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    bus[0, i:j] += sig * l * 1.4142
    bus[1, i:j] += sig * r * 1.4142

def env_adsr(n, a, d, s, r):
    """Attack / decay / sustain / release envelope; every segment is clamped to the note length."""
    e = np.ones(n) * s
    na = min(int(a * SR), n)
    e[:na] = np.linspace(0, 1, na, endpoint=False)
    nd = min(int(d * SR), n - na)
    if nd > 0:
        e[na:na + nd] = np.linspace(1, s, nd)
    nr = min(int(r * SR), n)
    if nr > 0:
        e[n - nr:] *= np.linspace(1, 0, nr)
    return e

def lowpass(x, fc, order=2):
    return sosfilt(butter(order, fc, "low", fs=SR, output="sos"), x)

def bandpass(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], "band", fs=SR, output="sos"), x)

# ------------------------------------------------------------------ instruments
def pad_note(f, dur, amp):
    n = int(dur * SR); t = t_axis(n)
    sig = np.zeros(n)
    for det in (-7, 0, 6):                      # cents: slow chorus
        ff = f * 2 ** (det / 1200)
        ph = rng.uniform(0, 2 * np.pi)
        sig += np.sin(2 * np.pi * ff * t + ph) + 0.28 * np.sin(4 * np.pi * ff * t + ph) + 0.08 * np.sin(6 * np.pi * ff * t)
    sig *= (1 + 0.06 * np.sin(2 * np.pi * 0.23 * t + rng.uniform(0, 6)))  # gentle swell
    return lowpass(sig / 3.4, 1800) * env_adsr(n, 1.6, 0.0, 1.0, 1.8) * amp

def pluck(f, amp, dur=1.1, bright=1.0):
    n = int(dur * SR); t = t_axis(n)
    sig = np.zeros(n)
    for k in range(1, 7):
        sig += (1 / k ** 1.3) * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (3.0 + k * 2.2 / bright))
    a = np.minimum(1, t / 0.004)
    return sig * a * amp / 1.8

def bell(f, amp, dur=2.2):
    n = int(dur * SR); t = t_axis(n)
    sig = (np.sin(2 * np.pi * f * t) * np.exp(-t * 2.2) + 0.45 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 4.0)
           + 0.22 * np.sin(2 * np.pi * f * 5.40 * t) * np.exp(-t * 7.0) + 0.12 * np.sin(2 * np.pi * f * 8.93 * t) * np.exp(-t * 11))
    return sig * np.minimum(1, t / 0.002) * amp

def bass_note(f, dur, amp):
    n = int(dur * SR); t = t_axis(n)
    sig = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    return lowpass(sig, 400) * env_adsr(n, 0.35, 0.4, 0.75, 0.9) * amp

def pop(amp, f0=1900, f1=1250, dur=0.06):
    n = int(dur * SR); t = t_axis(n)
    f = np.linspace(f0, f1, n)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 70) * amp

def whoosh(amp, dur=0.9, up=True):
    n = int(dur * SR); t = t_axis(n)
    noise = rng.standard_normal(n)
    out = np.zeros(n); seg = 2400
    for s0 in range(0, n, seg):
        frac = s0 / n
        fc = 350 * (9 ** (frac if up else 1 - frac))
        out[s0:s0 + seg] = bandpass(noise[s0:s0 + seg + 0], fc * 0.6, min(fc * 1.8, SR / 2 - 100), 1)
    shape = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return lowpass(out, 6000) * shape * amp

def shaker(amp):
    n = int(0.07 * SR); t = t_axis(n)
    return sosfilt(butter(2, 6000, "high", fs=SR, output="sos"), rng.standard_normal(n)) * np.exp(-t * 55) * amp

# ------------------------------------------------------------------ score
music = np.zeros((2, N)); verb_send = np.zeros((2, N)); sfx = np.zeros((2, N))

BPM = 80.0; BEAT = 60 / BPM; BAR = 4 * BEAT; CH = 2 * BAR   # chord every 2 bars = 6 s
CHORDS = [  # F major: Fmaj9 – Dm9 – B♭maj9 – Csus2
    ([53, 60, 64, 67, 69], 41, [65, 69, 72, 76, 79, 76, 72, 69]),
    ([50, 57, 60, 64, 65], 38, [62, 65, 69, 72, 76, 72, 69, 65]),
    ([46, 53, 57, 60, 62], 34, [58, 62, 65, 69, 72, 69, 65, 62]),
    ([48, 55, 60, 62, 67], 36, [60, 62, 67, 72, 74, 72, 67, 62]),
]
n_chords = int(np.ceil(85.0 / CH))
for c in range(n_chords):
    t0 = c * CH
    notes, root, arp = CHORDS[c % 4]
    for m in notes:
        add(music, t0, pad_note(midi(m), CH + 1.8, 0.055), pan=rng.uniform(-0.4, 0.4))
        add(verb_send, t0, pad_note(midi(m), CH + 1.8, 0.03))
    if t0 >= 5.5:
        for b in range(int(CH / BEAT)):
            add(music, t0 + b * BEAT, bass_note(midi(root), BEAT * 0.95, 0.09 if b % 2 == 0 else 0.05))
    if 5.5 <= t0 < 84:
        dens = 0.55 if 45 <= t0 < 58 else 1.0          # lighter under the gradient walkthrough
        for k in range(int(CH / (BEAT / 2))):
            m = arp[k % len(arp)]
            p = pluck(midi(m), 0.045 * dens, dur=1.0)
            add(music, t0 + k * BEAT / 2, p, pan=0.35 * np.sin(k))
            add(verb_send, t0 + k * BEAT / 2, p * 0.6)
    if 20 <= t0 < 70:
        for k in range(int(CH / (BEAT / 2))):
            add(music, t0 + k * BEAT / 2 + BEAT / 4, shaker(0.018 if k % 2 else 0.01), pan=0.25)

# ending: Fmaj9 bloom + low F
for m in [41, 53, 60, 64, 67, 69, 72]:
    add(music, 84.8, pad_note(midi(m), 6.2, 0.06), pan=rng.uniform(-0.5, 0.5))
    add(verb_send, 84.8, pad_note(midi(m), 6.2, 0.04))

# ------------------------------------------------------------------ sound design (timeline from demo.html)
def cue(t, sig, pan=0.0, verb=0.5):
    add(sfx, t, sig, pan); add(verb_send, t, sig * verb, pan)

F_TRIAD = [65, 69, 72]                     # F4 A4 C5: where the balanced surrogates "land"
LOSS_NOTE = [53, 67, 77]                   # raw losses: big Recon low, small ECR high (far apart)

# title: shimmer + mini bars balancing
cue(0.4, bell(midi(77), 0.10), 0.0, 0.9)
for i in range(3): cue(2.85 + i * 0.35, bell(midi(F_TRIAD[i]), 0.06, 1.8), -0.4 + i * 0.4)

# scene transitions
for t in (5.8, 19.8, 33.8, 46.2, 57.8, 69.8, 84.7):
    cue(t, whoosh(0.10 if t != 46.2 else 0.07), 0.0, 0.35)

# s1: pipeline pops, bars grow (pitched by size), the 80× gap
for i in range(7): cue(6.3 + i * 0.22, pop(0.045), -0.6 + i * 0.2, 0.2)
for i in range(3): cue(9.0 + i * 0.6, pluck(midi(LOSS_NOTE[i]), 0.07, 1.2), -0.3 + i * 0.3, 0.5)
cue(13.4, bell(midi(41), 0.07, 2.0), 0.0, 0.7); cue(13.45, bell(midi(78), 0.04, 1.6), 0.2, 0.7)   # wide, slightly tense interval
cue(15.6, pluck(midi(72), 0.05), 0.3, 0.6)

# s2: trunk / heads / losses build, every-loss-to-every-parameter shimmer, "it can hurt"
for k, t in enumerate((21.0, 21.8, 22.6)): cue(t, pop(0.05, 1500 + k * 300, 1000 + k * 250), -0.2 + k * 0.2, 0.3)
for k, t in enumerate((27.4, 27.9)): cue(t, pop(0.05, 1500 + k * 300, 1000 + k * 250), 0.2, 0.3)
for i in range(15): cue(28.6 + (i % 5) * 0.12 + (i // 5) * 0.18, pluck(midi([72, 74, 77, 79, 81][i % 5]), 0.022, 0.6), -0.6 + (i % 5) * 0.3, 0.6)
cue(30.6, pluck(midi(69), 0.07), -0.1, 0.5); cue(30.9, pluck(midi(64), 0.07), 0.1, 0.5)          # falling step: 0.961 → 0.844

# s3a: the equation, then the shared segments grow and the surrogates resolve onto a triad
cue(34.4, bell(midi(72), 0.08), 0.0, 0.8)
for i in range(3):
    cue(37.0 + i * 0.5, pluck(midi(LOSS_NOTE[i]), 0.05, 0.7), -0.3 + i * 0.3, 0.4)
    cue(38.2 + i * 0.5, bell(midi(F_TRIAD[i]), 0.075, 2.2), -0.3 + i * 0.3, 0.8)
cue(41.0, bell(midi(84), 0.05, 2.0), 0.3, 0.9)

# s3b: raw gradients, the SAME shared vector added three times (same note), surrogates, then d
for i in range(3): cue(47.2 + i * 0.35, pluck(midi(LOSS_NOTE[i]), 0.06, 0.9), -0.4 + i * 0.4, 0.4)
for i in range(3): cue(48.8 + i * 0.3, bell(midi(77), 0.06, 1.4), -0.4 + i * 0.4, 0.7)
for i in range(3): cue(50.4 + i * 0.3, pluck(midi(F_TRIAD[i]), 0.065, 1.0), -0.4 + i * 0.4, 0.5)
cue(52.6, pop(0.04, 1800, 1300), 0.0, 0.3)
for k, m in enumerate([53, 65, 69, 72, 77]): cue(53.6 + k * 0.03, bell(midi(m), 0.06, 2.6), -0.3 + k * 0.15, 0.9)

# s4: scanning Table 3, settle on the sweet spot, Eq. 9, three points
for i in range(10): cue(59.2 + i * 0.22, pop(0.03, 2200, 1700, 0.04), -0.5 + i * 0.1, 0.2)
cue(61.6, bell(midi(76), 0.08), 0.0, 0.8); cue(61.75, bell(midi(81), 0.05), 0.2, 0.8)
cue(64.4, bell(midi(72), 0.06), 0.0, 0.7)
for i in range(3): cue(65.8 + i * 0.8, pluck(midi([69, 72, 76][i]), 0.05, 0.9), -0.2 + i * 0.2, 0.5)

# s5: three stats, then the toy figure (plain MOO stays short of the optimum; MSOO resolves)
for k, m in enumerate([72, 76, 79]): cue(70.6 + k * 1.6, bell(midi(m), 0.085), [-0.3, 0, 0.3][k], 0.8)
cue(78.2, pluck(midi(67), 0.06, 1.0), -0.3, 0.5)
cue(80.0, bell(midi(77), 0.08, 2.4), 0.3, 0.9); cue(80.1, bell(midi(84), 0.04, 2.4), 0.3, 0.9)

# end card
cue(85.3, bell(midi(77), 0.09, 3.0), -0.2, 1.0); cue(85.55, bell(midi(84), 0.06, 3.0), 0.2, 1.0)
for i in range(3): cue(86.0 + i * 0.3, pluck(midi(F_TRIAD[i] + 12), 0.035, 0.8), -0.3 + i * 0.3, 0.6)

# ------------------------------------------------------------------ reverb + mix
ir_n = int(2.4 * SR); ti = t_axis(ir_n)
ir = [rng.standard_normal(ir_n) * np.exp(-ti / 0.55) for _ in range(2)]
for ch in range(2):
    ir[ch][: int(0.012 * SR)] = 0
    ir[ch] = lowpass(ir[ch], 5000) / np.sqrt(np.sum(ir[ch] ** 2))
wet = np.stack([fftconvolve(verb_send[ch], ir[ch])[:N] for ch in range(2)])

mix = 1.0 * music + 0.9 * sfx + 0.55 * wet
fade = np.ones(N)
fi, fo = int(0.6 * SR), int(3.2 * SR)
fade[:fi] = np.linspace(0, 1, fi); fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
mix *= fade
mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.95
mix = np.tanh(1.1 * mix) / np.tanh(1.1)          # very light soft-clip on peaks only
mix *= 10 ** (-1.5 / 20) / np.max(np.abs(mix))    # peak −1.5 dBFS
out = sys.argv[1] if len(sys.argv) > 1 else "msoo_demo_audio.wav"
wavfile.write(out, SR, (mix.T * 32767).astype(np.int16))
rms = 20 * np.log10(np.sqrt(np.mean(mix ** 2)) + 1e-12)
print(f"wrote {out}  ({DUR:.0f}s, {SR} Hz stereo, RMS {rms:.1f} dBFS)")
