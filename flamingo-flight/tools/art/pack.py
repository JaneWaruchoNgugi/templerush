"""Packs rendered frames into game atlases.  python pack.py <sprites_dir> <scenery_dir> <assets_dir>"""
import glob, json, math, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flamingo as F

spr, scn, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
PPU = 160   # pixels per model unit in the packed atlases
COLS = 4
meta = {}


def atlas(frames, name, cols=COLS, q=86):
    w, h = frames[0].size
    s = Image.new('RGBA', (w * cols, h * math.ceil(len(frames) / cols)))
    for i, f in enumerate(frames):
        s.paste(f, (i % cols * w, i // cols * h))
    s.save(f'{out}/{name}.webp', quality=q, method=6)


el = math.radians(9)
for name, a in F.anims().items():
    ims = [Image.open(p).convert('RGBA') for p in sorted(glob.glob(f'{spr}/{name}/*.png'))]
    assert len(ims) == len(a['f']), (name, len(ims))
    ppu = a.get('scale', 200)
    k = min(1, PPU / ppu)
    boxes = [i.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox() for i in ims]
    x0, y0 = max(0, min(b[0] for b in boxes) - 4), max(0, min(b[1] for b in boxes) - 4)
    x1, y1 = min(ims[0].width, max(b[2] for b in boxes) + 4), min(ims[0].height, max(b[3] for b in boxes) + 4)
    w, h = round((x1 - x0) * k), round((y1 - y0) * k)
    frames = [i.crop((x0, y0, x1, y1)).resize((w, h), Image.LANCZOS) for i in ims]
    # where the body centre lands in the frame
    cx, cy, cz = a['c']
    yaw = math.radians(a.get('yaw', 0))
    rx, ry = cx * math.cos(yaw) - cy * math.sin(yaw), cx * math.sin(yaw) + cy * math.cos(yaw)
    ox = ims[0].width / 2 - rx * ppu - x0
    oy = ims[0].height / 2 + (ry * math.sin(el) + cz * math.cos(el)) * ppu - y0
    meta[name] = dict(w=w, h=h, cols=COLS, n=len(frames), fps=a['fps'], ox=round(ox * k, 1), oy=round(oy * k, 1), ppu=round(ppu * k, 2))
    atlas(frames, name)

for i in range(1, 5):     # soft-edged, brighter clouds
    c = Image.open(f'{scn}/cloud{i}.png').convert('RGBA')
    al = c.getchannel('A')
    soft = ImageChops.darker(al.filter(ImageFilter.GaussianBlur(9)).point(lambda v: max(0, min(255, int((v - 105) * 1.9)))), al)
    if i < 4:             # drop stray puffs that aren't joined to the cloud
        small = soft.resize((c.width // 4, c.height // 4)).point(lambda v: 255 if v > 20 else 0)
        bx = small.getbbox()
        cx = (bx[0] + bx[2]) // 2
        for y in range(bx[1], bx[3]):
            if small.getpixel((cx, y)) == 255:
                ImageDraw.floodfill(small, (cx, y), 128)
                break
        keep = small.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(5)).resize(c.size)
        soft = ImageChops.multiply(soft, keep)
    rgb = ImageEnhance.Brightness(c.convert('RGB')).enhance(1.13)
    if i == 4:            # fade the ends so it can tile across wide screens
        fade = Image.new('L', c.size, 255)
        px = fade.load()
        W, H = c.size
        for x in range(W):
            v = int(255 * min(1, x / 260, (W - 1 - x) / 260))
            if v < 255:
                fade.paste(v, (x, 0, x + 1, H))
        soft = ImageChops.multiply(soft, fade)
    rgb.putalpha(soft)
    box = soft.getbbox()
    rgb = rgb.crop(box)
    rgb.thumbnail((2000 if i == 4 else 1000, 700))
    rgb.save(f'{out}/cloud{i}.webp', quality=84, method=6)
for n, size in (('lake', None), ('peak', None), ('moon', 360)):
    i = Image.open(f'{scn}/{n}.png').convert('RGBA')
    if size:
        i = i.crop(i.getbbox())
        i.thumbnail((size, size))
    if n == 'peak':       # the foothills dissolve into the cloud sea
        fade = Image.new('L', (1, i.height))
        for y in range(i.height):
            fade.putpixel((0, y), max(0, min(255, int(255 * (.84 - y / i.height) / .22))))
        i.putalpha(ImageChops.multiply(i.getchannel('A'), fade.resize(i.size)))
    i.save(f'{out}/{n}.webp', quality=86, method=6)
atlas([Image.open(f'{scn}/coin{i:02d}.png').convert('RGBA').resize((96, 96), Image.LANCZOS) for i in range(10)], 'coin', 5)
atlas([Image.open(f'{scn}/feather{i}.png').convert('RGBA').resize((120, 120), Image.LANCZOS) for i in (1, 2, 3)], 'feather', 3)
json.dump(meta, open(f'{out}/sprites.json', 'w'), indent=1)

# app icon: the standing bird's head on a sunrise disc
b = Image.open(f'{spr}/idle/00.png').convert('RGBA')
x0, y0, x1, y1 = b.getbbox()
head = b.crop((x1 - 215, y0 - 14, x1 + 12, y0 + 213)).resize((256, 256), Image.LANCZOS)
ic = Image.new('RGBA', (256, 256), (255, 200, 69, 255))
ic.alpha_composite(head)
m = Image.new('L', (1024, 1024), 0)
ImageDraw.Draw(m).ellipse((0, 0, 1023, 1023), fill=255)
ic.putalpha(m.resize((256, 256), Image.LANCZOS))
ic.save(f'{out}/icon.webp', quality=90)
print(meta)
