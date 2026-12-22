"""Compares the pictures scripts/raytrace-ref.mjs made with the Mitsuba reference. numpy + pillow.

    python compare.py <out folder> <spp> card [card ...]

Per 30 x 30 px block the mean colour (linear light) of both pictures, as CIELAB: dE76 and dL*. About 1 is the smallest
difference an eye finds between two large patches side by side. Pixels with glue or tape (mask.png) are left out and
listed apart. "Shadow" blocks use only the pixels where less than 90 % of the lamps' light arrives (from the reference).
"Level matched" first multiplies the candidate by one number per colour (the median ratio on the card), which removes an
overall difference of brightness and white balance: what is left is light and shape.
Writes <out>/report.md, and per card diff-*.png, whole.png and crops.png.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BLOCK = 30
out, spp, cards = sys.argv[1], sys.argv[2], sys.argv[3:]
NAMES = [('standard', 'Standard'), ('three', '3D paper'), ('raytrace', 'Ray traced (app export)'),
         ('tracer-paper', 'Ray traced, no finishing, 256 spp'), ('tracer-plain', 'Tracer alone, no paper detail'),
         ('tracer-oneface', 'Tracer alone, underside = face material'), ('ref-tracerlamp', 'Mitsuba with the tracer\'s lamp formula')]
SINKS = [('tracer-sink0', 0.0), ('tracer-sink0.004', 0.004), ('tracer-plain', 0.015), ('tracer-sink0.05', 0.05)]


def linear(path):
    v = np.asarray(Image.open(path).convert('RGB'), np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb8(x):
    x = np.clip(x, 0, 1)
    return (np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8)


def lum(x):
    return x @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def lab(rgb):
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], np.float32)
    t = rgb @ m.T / np.array([0.95047, 1.0, 1.08883], np.float32)
    f = np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def blocks(a):
    h, w = a.shape[0] // BLOCK * BLOCK, a.shape[1] // BLOCK * BLOCK
    return a[:h, :w].reshape(h // BLOCK, BLOCK, w // BLOCK, BLOCK, *a.shape[2:]).sum((1, 3))


def stats(cand, ref, where, least):
    n = blocks(where.astype(np.float32))
    ok = n >= least
    if not ok.any():
        return None
    mean = lambda x: (blocks(x * where[..., None]) / np.maximum(1, n)[..., None])[ok]
    a, b = lab(mean(cand)), lab(mean(ref))
    d = np.linalg.norm(a - b, axis=-1)
    ya, yb = lum(mean(cand)), lum(mean(ref))
    return {'blocks': int(ok.sum()), 'mean': float(d.mean()), 'median': float(np.median(d)), 'p99': float(np.percentile(d, 99)),
            'dL': float((a[:, 0] - b[:, 0]).mean()), 'medianPct': float(np.median(np.abs(ya - yb)) / yb.mean() * 100),
            'over2': float((d > 2).mean() * 100)}


def shift_of(cand, ref):
    """Whole-pixel offset (-3..3) at which the edges of both pictures agree best."""
    def edges(x):
        y = lum(x)
        return np.abs(np.diff(y, axis=1))[:-1] + np.abs(np.diff(y, axis=0))[:, :-1]
    a, b = edges(cand), edges(ref)
    best = max(((float((a[10 + dy:-10 + dy, 10 + dx:-10 + dx] * b[10:-10, 10:-10]).sum()), dx, dy) for dx in range(-3, 4) for dy in range(-3, 4)))
    return [best[1], best[2]]


def blur3(a):
    p = np.pad(a, 2, mode='edge')
    c = np.cumsum(np.cumsum(p, 0, dtype=np.float64), 1)
    c = np.pad(c, ((1, 0), (1, 0)))
    return ((c[5:, 5:] - c[:-5, 5:] - c[5:, :-5] + c[:-5, :-5]) / 25).astype(np.float32)


def heat(d, mask):
    """dL*: red = lighter than the reference, blue = darker, full colour at 10."""
    t = np.clip(d / 10, -1, 1)
    base = np.full((*d.shape, 3), 235, np.float32)
    colour = np.where((t > 0)[..., None], np.array([200, 30, 20], np.float32), np.array([20, 60, 200], np.float32))
    img = base + (colour - base) * np.abs(t)[..., None]
    img[mask] = 150
    return Image.fromarray(img.astype(np.uint8))


try:
    FONT = ImageFont.truetype('arial.ttf', 24)
except OSError:
    FONT = ImageFont.load_default()


def labelled(images, titles, rows=1):
    w, h = images[0].size
    per = len(images) // rows
    sheet = Image.new('RGB', (per * w + (per - 1) * 6, rows * (h + 34)), 'white')
    draw = ImageDraw.Draw(sheet)
    for i, im in enumerate(images):
        x, y = (i % per) * (w + 6), (i // per) * (h + 34)
        draw.text((x + 4, y + 4), titles[i], fill='black', font=FONT)
        sheet.paste(im, (x, y + 34))
    return sheet


def pick_windows(lit, mask, size=300, count=4):
    """The windows with the most shadow outline and no glue or tape in them."""
    s = (lit < 0.9) & ~mask
    edge = np.zeros(s.shape, np.float32)
    edge[:-1] += s[:-1] != s[1:]
    edge[:, :-1] += s[:, :-1] != s[:, 1:]
    edge[mask] = -4
    c = np.pad(np.cumsum(np.cumsum(edge, 0, dtype=np.float64), 1), ((1, 0), (1, 0)))
    score = c[size:, size:] - c[:-size, size:] - c[size:, :-size] + c[:-size, :-size]
    picked = []
    for _ in range(count):
        y, x = np.unravel_index(int(score.argmax()), score.shape)
        picked.append((int(x), int(y)))
        score[max(0, y - size):y + size, max(0, x - size):x + size] = -1e9
    return picked


report = ['# Render modes against the Mitsuba reference', '',
          f'Blocks of {BLOCK} x {BLOCK} px; dE = CIELAB difference of the block means; reference {spp} samples per pixel, 12 bounces.', '']
for card in cards:
    d = os.path.join(out, card)
    info = json.load(open(os.path.join(d, 'app.json')))
    ref = linear(os.path.join(d, 'ref', f'{spp}spp.png'))
    h, w = ref.shape[:2]
    mask = np.asarray(Image.open(os.path.join(d, 'mask.png')).convert('L')) > 127
    lit = np.fromfile(os.path.join(d, 'ref', 'shadow.f32'), np.float32).reshape(h, w)
    valid = ~mask
    shadow = valid & (lit < 0.9)
    pics = {n: linear(os.path.join(d, 'ref-tracerlamp', f'{spp}spp.png') if n == 'ref-tracerlamp' else os.path.join(d, f'{n}.png')) for n, _ in NAMES}
    report += [f'## {card}', '',
               f'Glue and tape pixels left out: {mask.mean() * 100:.1f} %. Shadow pixels: {shadow.mean() * 100:.1f} %.', '',
               '| Picture | level (R G B) | mean dE | median dE | 99th dE | blocks over 2 | median % | shadow mean | shadow median | shadow 99th | matched mean | matched median | matched 99th | matched shadow median | glue+tape mean |',
               '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    matched = {}
    numbers = {}
    for n, title in NAMES:
        c = pics[n]
        assert c.shape == ref.shape, (n, c.shape, ref.shape)
        gain = np.array([np.median((ref[..., k][valid] + 1e-4) / (c[..., k][valid] + 1e-4)) for k in range(3)], np.float32)
        matched[n] = c * gain
        a, s = stats(c, ref, valid, BLOCK * BLOCK // 2), stats(c, ref, shadow, 90)
        am, sm = stats(matched[n], ref, valid, BLOCK * BLOCK // 2), stats(matched[n], ref, shadow, 90)
        g = stats(c, ref, mask, 450)
        numbers[n] = {'gain': (1 / gain).round(4).tolist(), 'all': a, 'shadow': s, 'matched': am, 'matchedShadow': sm, 'glueTape': g, 'shift': shift_of(c, ref)}
        level = ' '.join(f'{x:.3f}' for x in 1 / gain)
        report.append(f"| {title} | {level} | {a['mean']:.2f} | {a['median']:.2f} | {a['p99']:.1f} | {a['over2']:.1f} % | {a['medianPct']:.2f} | "
                      f"{s['mean']:.2f} | {s['median']:.2f} | {s['p99']:.1f} | {am['mean']:.2f} | {am['median']:.2f} | {am['p99']:.1f} | {sm['median']:.2f} | {g['mean']:.2f} |")
        dL = lab(matched[n])[..., 0] - lab(ref)[..., 0]
        heat(dL, mask).save(os.path.join(d, f'diff-{n}.png'))
    report += ['', 'Edge offset against the reference, px (x, y): ' + ', '.join(f"{t} {numbers[n]['shift']}" for n, t in NAMES), '']

    # light leaks and dark lines: single pixels (5 x 5 mean) far from the reference, same lamp formula on both sides
    base = blur3(lum(pics['ref-tracerlamp']))
    report += ['| sinkMm | pixels over 10 % lighter (leaks) | pixels over 10 % darker (dark lines) | same in shadow: lighter / darker | mean block dE |', '|---|---|---|---|---|']
    for n, sink in SINKS:
        c = pics[n] if n in pics else linear(os.path.join(d, f'{n}.png'))
        r = (blur3(lum(c)) + 0.004) / (base + 0.004)
        hi, lo = valid & (r > 1.1), valid & (r < 0.9)
        e = stats(c, pics['ref-tracerlamp'], valid, BLOCK * BLOCK // 2)
        report.append(f'| {sink} | {int(hi.sum())} | {int(lo.sum())} | {int((hi & shadow).sum())} / {int((lo & shadow).sum())} | {e["mean"]:.3f} |')
    report.append('')
    # the tracer against Mitsuba with the tracer's own lamp formula and through-colour: the two choices where they differ
    e = linear(os.path.join(d, 'ref-entered', f'{spp}spp.png'))
    c = pics['tracer-plain']
    r = (blur3(lum(c)) + 0.004) / (blur3(lum(e)) + 0.004)
    a, s = stats(c, e, valid, BLOCK * BLOCK // 2), stats(c, e, shadow, 90)
    report += [f"Tracer against Mitsuba taking its two choices: mean dE {a['mean']:.2f}, median {a['median']:.2f}, 99th {a['p99']:.2f}; shadows median {s['median']:.2f}, "
               f"99th {s['p99']:.2f}; pixels over 10 % lighter {int((valid & (r > 1.1)).sum())}, darker {int((valid & (r < 0.9)).sum())}.", '']
    traced = '; '.join(f"{k} {v['spp']} spp in {v['seconds']} s" for k, v in info['traced'].items())
    report += ['Render times: ' + ', '.join(f"{m} export {v['exportSeconds']:.2f} s" for m, v in info['modes'].items()) + f'; tracer alone: {traced}.', '']
    json.dump(numbers, open(os.path.join(d, 'numbers.json'), 'w'), indent=1)

    four = [('standard', 'Standard'), ('three', '3D paper'), ('raytrace', 'Ray traced'), ('ref', 'Mitsuba')]
    full = {n: Image.fromarray(srgb8(ref if n == 'ref' else pics[n])) for n, _ in four}
    labelled([full[n].resize((600, 840), Image.LANCZOS) for n, _ in four], [t for _, t in four]).save(os.path.join(d, 'whole.png'))
    wins = pick_windows(lit, mask)
    tiles = [full[n].crop((x, y, x + 300, y + 300)) for x, y in wins for n, _ in four]
    labelled(tiles, [f'{t}  {x},{y}' for x, y in wins for _, t in four], rows=len(wins)).save(os.path.join(d, 'crops.png'))
    diffs = [('standard', 'Standard - Mitsuba'), ('three', '3D paper - Mitsuba'), ('tracer-paper', 'Ray traced - Mitsuba')]
    labelled([Image.open(os.path.join(d, f'diff-{n}.png')).resize((600, 840), Image.LANCZOS) for n, _ in diffs], [t for _, t in diffs]).save(os.path.join(d, 'diffs.png'))

open(os.path.join(out, 'report.md'), 'w', encoding='utf-8').write('\n'.join(report) + '\n')
print('\n'.join(report))
