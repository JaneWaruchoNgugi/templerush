"""Cut the environment art into game layers.

- Parallax sheet: the checkerboard 'transparency' is painted into the pixels, so it is keyed out
  (neutral light-grey pixels connected to the outside), then the sheet is split into its 5 strips.
- Waterfall sheet: 3x3 grid -> one strip of 9 equal frames.
- Bird sheet: 4x3 grid -> one strip of 12 equal frames.
- Platform tileset: every tile cut out by its own outline and saved as its own PNG.

python -I slice_environment.py SRC_DIR OUT_DIR
"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, out = sys.argv[1], sys.argv[2]
# SRC_DIR holds the originals under these names: parallax.png, waterfall.png, bird.png, platforms.png
os.makedirs(out, exist_ok=True)
meta = {}

# ---------------------------------------------------------------- parallax strips
a = np.asarray(Image.open(os.path.join(src, 'parallax.png')).convert('RGB')).astype(np.int16)
neutral = (a.min(2) > 212) & ((a.max(2) - a.min(2)) < 10)
lab, n = nd.label(neutral)
edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
# checker squares are separate components, so grow: any neutral pixel within the
# outside region's reach (iteratively connected through 2px gaps) is background
bgm = np.isin(lab, list(edge))
for _ in range(40):
    grown = nd.binary_dilation(bgm, iterations=2) & neutral
    if (grown == bgm).all(): break
    bgm = grown | bgm
# enclosed patches of checkerboard (e.g. between trees): areas that are almost all neutral grey
dense = nd.uniform_filter(neutral.astype(float), 15) > 0.9
bgm = bgm | (nd.binary_dilation(dense, iterations=4) & neutral)
bgm = nd.binary_closing(bgm, iterations=1)
alpha = np.where(bgm, 0, 255).astype(np.uint8)
alpha = (nd.gaussian_filter(alpha.astype(float), 0.8)).clip(0, 255).astype(np.uint8)
alpha[bgm & (nd.binary_erosion(bgm, iterations=1))] = 0
rgba = np.dstack([a.astype(np.uint8), alpha])
rows = (alpha > 40).mean(1)
# the five strips are separated by thin light gaps near these rows
cuts = [0] + [t - 14 + int(np.argmin(rows[t - 14:t + 14])) for t in (208, 387, 588, 800)] + [len(rows)]
bands = list(zip(cuts, cuts[1:]))
names = ['mountains', 'floating_islands', 'temple_ruins', 'jungle_trees', 'ground_wall']
# clean leftover checker specks along the cloud edges of the sky layer
y0, y1 = bands[0]
sky = rgba[y0:y1]
loose = (a[y0:y1].min(2) > 200) & ((a[y0:y1].max(2) - a[y0:y1].min(2)) < 14)
for _ in range(4):
    near = nd.binary_dilation(sky[:, :, 3] < 40, iterations=3)
    sky[:, :, 3][near & loose] = 0
small = nd.label(sky[:, :, 3] > 40)
sizes = nd.sum(np.ones_like(small[0]), small[0], range(1, small[1] + 1))
for i, sz in enumerate(sizes):
    if sz < 400: sky[:, :, 3][small[0] == i + 1] = 0
for nm, (y0, y1) in zip(names, bands):
    Image.fromarray(rgba[y0:y1]).save(os.path.join(out, 'layer_%s.png' % nm))
    meta['layer_' + nm] = {'width': rgba.shape[1], 'height': y1 - y0}
print('parallax bands', bands)

# ---------------------------------------------------------------- grids
def grid(fn, cols, rows, name, ms, scale=0.5):
    im = Image.open(os.path.join(src, fn)).convert('RGBA')
    cw, ch = im.width // cols, im.height // rows
    cells = [im.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)) for r in range(rows) for c in range(cols)]
    # one shared trim box so frames stay registered
    box = None
    for c in cells:
        b = c.getbbox()
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    cells = [c.crop(box) for c in cells]
    cells = [c.resize((round(c.width * scale), round(c.height * scale)), Image.LANCZOS) for c in cells]  # drawn small in game
    w, h = cells[0].size
    sheet = Image.new('RGBA', (w * len(cells), h))
    for i, c in enumerate(cells): sheet.paste(c, (i * w, 0))
    sheet.save(os.path.join(out, name + '.png'))
    meta[name] = {'image': name + '.png', 'frameWidth': w, 'frameHeight': h, 'frameCount': len(cells), 'frameDuration': ms, 'loop': True}
    print(name, len(cells), w, h)

grid('waterfall.png', 3, 3, 'waterfall', 90)
grid('bird.png', 4, 3, 'bird', 60)

# ---------------------------------------------------------------- platform tiles
TILES = {  # (x, y) of a point inside each tile on the 1536x1024 tileset -> name
    (150, 140): 'plain_1', (460, 140): 'plain_2', (770, 140): 'rune_square', (1080, 140): 'plain_3', (1380, 140): 'plain_4',
    (150, 400): 'gold_rune', (470, 400): 'torches', (770, 400): 'leafy', (1080, 400): 'crystal', (1380, 400): 'carved_face',
    (150, 640): 'treasure_chest', (470, 660): 'gold_circle', (770, 660): 'crown', (1080, 660): 'star', (1380, 700): 'finish_flag',
    (120, 900): 'pillar_wall', (370, 900): 'slope', (620, 900): 'stairs', (835, 900): 'small_float', (975, 900): 'thin_pillar',
    (1105, 900): 'rune_pillar', (1270, 900): 'rune_block', (1455, 900): 'small_block',
}
p = np.asarray(Image.open(os.path.join(src, 'platforms.png')).convert('RGBA'))
lab, n = nd.label(nd.binary_dilation(p[:, :, 3] > 60, iterations=2))
os.makedirs(os.path.join(out, 'platforms'), exist_ok=True)
meta['platforms'] = {}
for (x, y), name in TILES.items():
    # nearest labelled pixel to the hint point
    win = lab[max(0, y - 60):y + 60, max(0, x - 60):x + 60]
    ids, counts = np.unique(win[win > 0], return_counts=True)
    li = ids[np.argmax(counts)]
    s = nd.find_objects((lab == li).astype(np.int32))[0]
    keep = nd.binary_dilation(lab[s] == li, iterations=3)
    tile = p[s].copy(); tile[~keep] = 0
    im = Image.fromarray(tile); im = im.crop(im.getbbox())
    im.save(os.path.join(out, 'platforms', name + '.png'))
    meta['platforms'][name] = {'image': 'platforms/%s.png' % name, 'width': im.width, 'height': im.height}
print('platform tiles', len(meta['platforms']))
json.dump(meta, open(os.path.join(out, 'environment.json'), 'w'), indent=2)

# walkable surface of each platform: first row where the tile spans most of its width
for name, v in meta['platforms'].items():
    a = np.asarray(Image.open(os.path.join(out, v['image'])))[:, :, 3] > 80
    v['surface'] = round(int(np.argmax(a.mean(1) > 0.55)) / a.shape[0], 3)
json.dump(meta, open(os.path.join(out, 'environment.json'), 'w'), indent=2)
