"""Slice Charles's '3D Adventurer Animation Sprite Sheet' into one clean strip per animation.

- Removes the green caption pills (and their text) from the sheet.
- Finds each figure as a connected region of solid pixels, drops loose confetti specks,
  splits figures that touch, and keeps soft edges, dust and motion trails attached to a figure.
- Packs every animation into a single row of equal cells, all sharing one cell size and one anchor
  (bottom centre), and writes metadata in the ExplorerAnimator format.

python -I slice_character.py SHEET.png OUT_DIR
"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
A = np.asarray(Image.open(src).convert('RGBA')).copy()
H, W = A.shape[:2]

# 1. caption pills: large dark-green regions
r, g, b, al = [A[:, :, i].astype(int) for i in range(4)]
green = (g > r + 18) & (g > b + 5) & (al > 60) & (r < 120)
gl, gn = nd.label(nd.binary_closing(green, iterations=2))
for i, s in enumerate(nd.find_objects(gl)):
    h, w = s[0].stop - s[0].start, s[1].stop - s[1].start
    if w > 120 and 20 < h < 60:
        y0, y1 = max(0, s[0].start - 4), min(H, s[0].stop + 4)
        x0, x1 = max(0, s[1].start - 4), min(W, s[1].stop + 4)
        A[y0:y1, x0:x1, 3] = 0

# name, state, region (x0, y0, x1, y1), ms per frame, loop, scale
ANIMS = [
    ('idle', 'IDLE', (0, 0, 760, 215), 130, True, 0.92),
    ('breathing', 'BREATHING', (760, 0, 1536, 215), 170, True, 0.92),
    ('prepare_jump', 'PREPARE_JUMP', (0, 215, 760, 415), 80, False, 1.0),
    ('jump_takeoff', 'JUMP', (760, 215, 1536, 415), 65, False, 1.0),
    ('airborne', 'AIRBORNE', (0, 415, 860, 620), 80, True, 1.0),
    ('landing', 'LANDING', (860, 415, 1536, 620), 70, False, 1.0),
    ('success', 'SUCCESS', (0, 620, 740, 818), 100, False, 1.0),
    ('falling', 'FALLING', (740, 620, 1536, 818), 90, True, 1.0),
    ('cashout_celebration', 'CASHOUT_CELEBRATION', (0, 818, 840, 1024), 100, False, 1.0),
    ('victory_celebration', 'VICTORY', (840, 818, 1536, 1024), 100, True, 1.0),
]

def frames_in(region):
    x0, y0, x1, y1 = region
    sub = A[y0:y1, x0:x1]
    solid = sub[:, :, 3] > 110
    solid = nd.binary_opening(solid, iterations=1)
    lab, n = nd.label(nd.binary_dilation(solid, iterations=2))
    comps = []
    for i, s in enumerate(nd.find_objects(lab)):
        if s is None: continue
        m = lab[s] == i + 1
        if m.sum() < 2500 or (s[0].stop - s[0].start) < 70:   # confetti, coins, specks
            continue
        comps.append((s, i + 1))
    widths = sorted(s[1].stop - s[1].start for s, _ in comps)
    med = widths[len(widths) // 2]
    out = []
    for s, li in comps:
        w = s[1].stop - s[1].start
        k = int(round(w / (med * 1.0))) if w > med * 1.6 else 1
        if k == 1:
            out.append((s[1].start, s[1].stop, lab == li))
            continue
        # split touching figures at the emptiest columns
        colsum = (solid & (lab == li)).sum(0)
        cuts = [s[1].start]
        for j in range(1, k):
            c = s[1].start + int(w * j / k)
            lo, hi = c - int(med * 0.3), c + int(med * 0.3)
            cuts.append(lo + int(np.argmin(colsum[lo:hi])))
        cuts.append(s[1].stop)
        for a_, b_ in zip(cuts, cuts[1:]):
            m = np.zeros_like(solid); m[:, a_:b_] = lab[:, a_:b_] == li
            out.append((a_, b_, m))
    out.sort(key=lambda t: t[0])
    figs = []
    for a_, b_, m in out:
        keep = nd.binary_dilation(m, iterations=5)
        img = sub.copy(); img[~keep] = 0
        ys, xs = np.nonzero(img[:, :, 3] > 8)
        figs.append(Image.fromarray(img[ys.min():ys.max() + 1, xs.min():xs.max() + 1]))
    return figs

all_figs = {}
for name, state, region, ms, loop, scale in ANIMS:
    figs = frames_in(region)
    if scale != 1.0:
        figs = [f.resize((round(f.width * scale), round(f.height * scale)), Image.LANCZOS) for f in figs]
    all_figs[name] = figs

pad = 6
cw = max(f.width for fs in all_figs.values() for f in fs) + pad * 2
ch = max(f.height for fs in all_figs.values() for f in fs) + pad * 2
cw += cw % 2
manifest = {'character': 'Temple Rush explorer (sliced from 3D Adventurer Animation Sprite Sheet)', 'animations': {}}
for name, state, region, ms, loop, scale in ANIMS:
    figs = all_figs[name]
    sheet = Image.new('RGBA', (cw * len(figs), ch), (0, 0, 0, 0))
    for i, f in enumerate(figs):
        sheet.alpha_composite(f, (i * cw + (cw - f.width) // 2, ch - pad - f.height))
    fn = 'explorer_%s.png' % name
    sheet.save(os.path.join(out, fn))
    manifest['animations'][name] = {
        'name': name, 'state': state, 'image': fn, 'frameWidth': cw, 'frameHeight': ch,
        'frameCount': len(figs), 'frameDuration': ms, 'loop': loop,
        'anchor': {'x': 0.5, 'y': round((ch - pad) / ch, 4)},
    }
    print('%-20s %2d frames  cell %dx%d' % (name, len(figs), cw, ch))
json.dump(manifest, open(os.path.join(out, 'explorer_sprites.json'), 'w'), indent=2)
