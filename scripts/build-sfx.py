"""Builds public/sfx from CC0 recordings (sources and authors in public/sfx/CREDITS.md).

usage: python scripts/build-sfx.py <sources folder> [name filter]
needs: numpy, scipy, ffmpeg. The app never runs this; it only ships the result.
"""
import pathlib
import subprocess
import sys

import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

SR = 44100
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'sfx'
cache = {}


def load(src, name):
    if name not in cache:
        found = sorted(src.rglob(name + '.*'))
        assert len(found) == 1, (name, found)
        raw = subprocess.run(
            ['ffmpeg', '-v', 'error', '-i', str(found[0]), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
            capture_output=True, check=True).stdout
        cache[name] = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
    return cache[name]


def filt(x, kind, f):
    return sosfilt(butter(2, f, kind, fs=SR, output='sos'), x, axis=0)


def room(seconds, dark, seed=7):
    n = int(seconds * SR)
    ir = np.random.default_rng(seed).normal(size=(n, 2)) * np.exp(-6.9 * np.linspace(0, 1, n))[:, None]
    ir = filt(filt(ir, 'low', dark), 'high', 180)
    return ir / np.sqrt((ir**2).sum(0))


ROOMS = {'small': room(0.35, 5000), 'hall': room(1.9, 4200)}


def layer(src, name, a=0.0, b=None, at=0.0, db=0.0, rate=1.0, lo=None, hi=None, fade=0.03, fin=0.002, pan=0.0, rev=False):
    """One recording: cut a..b, start at `at`; `hi` is a high-pass, `lo` a low-pass."""
    x = load(src, name)[int(a * SR):None if b is None else int(b * SR)].copy()
    if rev:
        x = x[::-1].copy()
    if rate != 1.0:
        x = resample_poly(x, 100, round(100 * rate), axis=0)
    x = x / (np.abs(x).max() + 1e-9)
    if hi:
        x = filt(x, 'high', hi)
    if lo:
        x = filt(x, 'low', lo)
    k, j = min(len(x), int(fade * SR)), min(len(x), int(fin * SR))
    x[len(x) - k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None] ** 2
    x[:j] *= np.linspace(0, 1, j)[:, None]
    x *= np.array([np.sqrt(1 - pan), np.sqrt(1 + pan)]) * 10 ** (db / 20)
    return np.vstack([np.zeros((int(at * SR), 2)), x])


def mix(layers, wet=0.0, space='small'):
    y = np.zeros((max(map(len, layers)), 2))
    for x in layers:
        y[:len(x)] += x
    if wet:
        tail = fftconvolve(y, ROOMS[space], axes=0) * wet
        tail[:len(y)] += y
        y = tail
    return y


def master(y, level):
    """`level`: loudest 60 ms in dBFS RMS. Peaks bend softly instead of clipping."""
    n = int(0.06 * SR)
    p = np.convolve((y**2).mean(1), np.ones(n) / n)
    y = y * 10 ** (level / 20) / np.sqrt(p.max())
    y = np.tanh(y / 0.84) * 0.84
    quiet = np.nonzero(np.abs(y).max(1) > 10 ** (-62 / 20))[0]
    y = y[:quiet[-1] + 1]
    k = min(len(y), int(0.01 * SR))
    y[len(y) - k:] *= np.linspace(1, 0, k)[:, None]
    return y


def recipes(src):
    def L(name, **k):
        return layer(src, name, **k)

    r = {}
    # Case reel: a toy ratchet tooth over a wooden body. Four takes, never the same twice.
    for i, t in enumerate((0.44, 0.69, 0.95, 1.26)):
        r[f'tick-case-{i + 1}'] = (-25, [L('376195', a=t - 0.004, b=t + 0.05, fade=0.03),
                                         L('wood_hammer_02', b=0.07, db=-4, lo=1400, rate=1 + 0.05 * i, fade=0.05)], 0.08, 'small')
    # Upgrade dial: steel freewheel pawl.
    for i, t in enumerate((0.29, 0.80, 1.30, 1.69)):
        r[f'tick-dial-{i + 1}'] = (-26, [L('156996', a=t - 0.006, b=t + 0.06, hi=300, fade=0.04),
                                         L('metalLatch', a=0.035, b=0.09, db=-9, rate=1.3 + 0.06 * i, fade=0.04)], 0.1, 'small')
    # Daily wheel: the flapper of a real prize wheel.
    for i, t in enumerate((0.08, 0.25, 0.43, 0.60)):
        r[f'tick-wheel-{i + 1}'] = (-24, [L('398235', a=t - 0.004, b=t + 0.075, fade=0.04)], 0.1, 'small')
    # Battle: revolver cylinder.
    for i, t in enumerate((0.31, 0.36, 0.50, 0.58)):
        r[f'tick-duel-{i + 1}'] = (-26, [L('139001', a=t - 0.004, b=t + 0.04, fade=0.025),
                                         L('wood_hammer_01', b=0.06, db=-6, lo=900, fade=0.04)], 0.08, 'small')

    r['arm-case'] = (-19, [L('481789', a=0.19, b=0.47, db=-2),
                           L('386698', a=0.44, b=1.5, at=0.13, db=0, fade=0.3),
                           L('slam_02', at=0.15, db=-7, lo=700)], 0.18, 'small')
    r['arm-dial'] = (-20, [L('chips-stack-1', db=-3), L('404049', at=0.12, db=-1),
                           L('774635', a=2.45, at=0.0, db=-9, hi=700, fin=0.2, fade=0.03)], 0.2, 'small')
    r['arm-wheel'] = (-21, [L('398236', b=0.5, rate=1.15, fade=0.25, db=0), L('cloth3', db=-8, hi=400)], 0.15, 'small')

    # Reveals: what it is worth decides how many layers it gets.
    r['drop-quiet'] = (-25, [L('bookPlace1', lo=2600)], 0.1, 'small')
    r['drop-common'] = (-21, [L('bookPlace3', db=0), L('metalLatch', at=0.02, db=-8), L('chip-lay-1', at=0.05, db=-7)], 0.18, 'small')
    r['drop-rare'] = (-19, [L('slam_02', db=-3), L('metalLatch', db=-5),
                            L('490831', at=0.03, db=-2, hi=200), L('343462', at=0.34, db=-15)], 0.28, 'hall')
    r['drop-epic'] = (-17, [L('560156', b=2.2, db=0, fade=1.2), L('slam_03', db=-5),
                            L('456965', at=0.08, db=-3, fade=0.6),
                            L('17502', a=0.5, b=1.6, at=0.3, db=-14, fade=0.4)], 0.3, 'hall')
    r['drop-legendary'] = (-14.5, [L('774635', a=2.48, db=-6, fin=0.2, fade=0.03),
                                   L('222517', b=3.2, at=0.4, db=1, fade=1.8),
                                   L('slam_03', at=0.4, db=-6),
                                   L('397355', at=0.44, db=-2, fade=0.4),
                                   L('419594', a=0.05, b=3.4, at=0.55, db=-9, fade=1.6),
                                   L('184372', a=1.6, b=3.9, at=0.85, db=-13, fade=1.0)], 0.3, 'hall')

    r['upgrade-win'] = (-16, [L('slam_03', db=-4), L('560156', b=1.6, db=-3, fade=0.9),
                              L('397353', at=0.04, db=0, fade=0.3), L('419594', a=0.05, b=2.4, at=0.2, db=-12, fade=1.2)], 0.28, 'hall')
    r['upgrade-lose'] = (-20, [L('slam_02', db=-1), L('metal_close_01', at=0.05, db=-9, lo=2500),
                               L('369394', b=1.6, at=0.02, db=-4, rate=0.8, fade=1.0)], 0.22, 'hall')

    r['wheel-win'] = (-20, [L('343462', db=-5), L('17502', a=0.26, b=1.1, at=0.05, db=-7, fade=0.4),
                            L('456965', b=1.8, at=0.02, db=-3, fade=1.0)], 0.2, 'small')
    r['wheel-jackpot'] = (-16, [L('397354', db=0, fade=0.3), L('361346', a=0.0, b=2.6, at=0.35, db=-7, fade=0.9),
                                L('184372', a=1.6, b=3.6, at=0.5, db=-10, fade=0.9)], 0.22, 'hall')

    r['bell'] = (-21, [L('871008', a=0.0, b=0.55, fade=0.2)], 0.2, 'hall')
    r['duel-hit'] = (-19, [L('slam_06', db=0), L('chips-collide-3', a=0.1, at=0.06, db=-8)], 0.18, 'small')
    r['duel-win'] = (-16, [L('871008', b=1.3, db=-6, fade=0.5), L('397353', at=0.25, db=-1, fade=0.3),
                           L('333405', b=3.0, at=0.3, db=-5, fade=1.4)], 0.2, 'hall')
    r['duel-lose'] = (-20, [L('456963', db=0, fade=0.6)], 0.2, 'hall')
    r['duel-tie'] = (-22, [L('871008', b=0.4, fade=0.2), L('871008', b=0.4, at=0.2, db=-2, fade=0.2)], 0.2, 'hall')

    for i in range(3):
        r[f'stack-{i + 1}'] = (-24, [L(f'chips-stack-{(2, 4, 5)[i]}')], 0.1, 'small')
    r['forge'] = (-16, [L('270589', a=0.28, b=0.62, db=-5, fade=0.15), L('270588', a=0.41, at=0.34, db=0, fade=0.5),
                        L('slam_03', at=0.34, db=-5), L('774635', a=2.55, at=0.0, db=-13, fin=0.2)], 0.28, 'hall')

    # A ledger entry: rubber stamp on paper. Bigger tasks also ring the shop bell.
    r['stamp'] = (-20, [L('470710', a=0.48, b=0.95, db=0, fade=0.2), L('346835', b=0.3, at=0.1, db=-13)], 0.1, 'small')
    r['stamp-big'] = (-18, [L('470710', a=0.48, b=0.95, db=0, fade=0.2), L('209578', a=0.33, b=1.7, at=0.16, db=-8, fade=0.8)], 0.15, 'small')
    r['level-up'] = (-18, [L('397354', db=0, fade=0.3), L('456965', b=2.0, at=0.1, db=-8, fade=1.0)], 0.22, 'hall')
    r['rank-up'] = (-16, [L('369394', b=1.2, db=-3, fade=0.8), L('397355', at=0.05, db=0, fade=0.3),
                          L('333405', b=2.8, at=0.35, db=-10, fade=1.3), L('419594', a=0.05, b=2.6, at=0.2, db=-12, fade=1.2)], 0.25, 'hall')

    r['coin-1'] = (-24, [L('343462')], 0.1, 'small')
    r['coin-2'] = (-23, [L('17502', a=0.26, b=1.0, fade=0.4)], 0.1, 'small')
    r['register'] = (-19, [L('209578', b=2.0, fade=0.8)], 0.08, 'small')
    r['error'] = (-23, [L('wood_hit_08', lo=1800), L('wood_hit_08', at=0.13, db=-2, lo=1400, rate=0.88)], 0.08, 'small')

    r['ui-select-1'] = (-31, [L('566176', a=0.01, db=0), L('wood_hammer_02', b=0.05, db=-6, lo=1500)], 0, 'small')
    r['ui-select-2'] = (-31, [L('566176', a=0.01, db=0, rate=1.08), L('wood_hammer_02', b=0.05, db=-7, lo=1500, rate=1.1)], 0, 'small')
    r['ui-toggle'] = (-29, [L('278205', a=0.02, b=0.35, fade=0.1)], 0, 'small')
    r['ui-confirm'] = (-26, [L('404049', b=0.25, fade=0.1), L('chip-lay-1', at=0.03, db=-7)], 0.05, 'small')
    r['ui-page-1'] = (-29, [L('397548', b=0.42, fade=0.15, hi=250)], 0, 'small')
    r['ui-page-2'] = (-29, [L('346835', b=0.42, fade=0.15, hi=250)], 0, 'small')
    return r


def main():
    src = pathlib.Path(sys.argv[1])
    only = sys.argv[2] if len(sys.argv) > 2 else ''
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for name, (level, layers, wet, space) in recipes(src).items():
        if only not in name:
            continue
        y = master(mix(layers, wet, space), level)
        out = OUT / f'{name}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-',
                        '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '112k', str(out)],
                       input=y.astype('<f4').tobytes(), check=True)
        total += out.stat().st_size
        print(f'{name:16} {len(y) / SR:5.2f} s  peak {20 * np.log10(np.abs(y).max()):5.1f} dB  {out.stat().st_size / 1024:5.1f} KB')
    print(f'total {total / 1024:.0f} KB')


if __name__ == '__main__':
    main()
