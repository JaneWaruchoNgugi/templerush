"""Pack rendered frames into one transparent sheet per animation and write metadata."""
import sys, os, json, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
import numpy as np
src, dst = sys.argv[1], sys.argv[2]
ANIMS = [('idle', 'IDLE', 8, 125, True), ('breathing', 'BREATHING', 6, 160, True), ('prepare_jump', 'PREPARE_JUMP', 6, 70, False),
         ('jump_takeoff', 'JUMP', 6, 55, False), ('airborne', 'AIRBORNE', 8, 75, True), ('landing', 'LANDING', 6, 60, False),
         ('success', 'SUCCESS', 6, 100, False), ('falling', 'FALLING', 8, 85, True),
         ('cashout_celebration', 'CASHOUT_CELEBRATION', 10, 100, False), ('victory_celebration', 'VICTORY', 12, 100, True)]
anchor = json.load(open(os.path.join(src, 'render_meta.json')))['anchor']
os.makedirs(dst, exist_ok=True)
allmeta = {'character': 'Temple Rush explorer', 'image_format': 'png-rgba', 'layout': 'single row, left to right', 'animations': {}}
problems = []
for name, state, n, ms, loop in ANIMS:
    fs = sorted(glob.glob(os.path.join(src, 'frames', name, '*.png')))
    assert len(fs) == n, (name, len(fs))
    ims = [Image.open(f).convert('RGBA') for f in fs]
    w, h = ims[0].size
    sheet = Image.new('RGBA', (w * n, h), (0, 0, 0, 0))
    for i, im in enumerate(ims):
        a = np.asarray(im)[:, :, 3]
        if a[:2].max() or a[-2:].max() or a[:, :2].max() or a[:, -2:].max():
            problems.append('%s frame %d touches the frame edge' % (name, i))
        sheet.paste(im, (i * w, 0))
    fn = 'explorer_%s.png' % name
    sheet.save(os.path.join(dst, fn))
    m = {'name': name, 'state': state, 'image': fn, 'frameWidth': w, 'frameHeight': h, 'frameCount': n,
         'frameDuration': ms, 'loop': loop, 'anchor': {'x': anchor[0], 'y': anchor[1]},
         'anchorPixels': {'x': round(anchor[0] * w), 'y': round(anchor[1] * h)}}
    json.dump(m, open(os.path.join(dst, 'explorer_%s.json' % name), 'w'), indent=2)
    allmeta['animations'][name] = m
json.dump(allmeta, open(os.path.join(dst, 'explorer_sprites.json'), 'w'), indent=2)
print('anchor', anchor); print('\n'.join(problems) or 'no cropping')
