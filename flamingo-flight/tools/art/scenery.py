"""Flamingo Flight scenery: Lake Nakuru shore, Mount Kenya, clouds, moon (Blender / bpy, Cycles).

  python scenery.py <out_dir> [--only lake,peak,cloud,moon] [--samples N] [--pct N]

Everything renders on a transparent film, so the game paints its own sky behind each layer.
"""
import bpy, math, os, random, sys
from mathutils import Vector as V, noise
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import flamingo as F
from flamingo import Geo, lin, mix, smooth, PI, R


def fbm(x, y, z=0, o=5, g=.5):
    s, a = 0, 1
    for i in range(o):
        s += a * noise.noise(V((x, y, z + 7.3 * i)))
        x, y, z, a = x * 2.03, y * 2.03, z * 2.03, a * g
    return s


def ridged(x, y, z=0, o=6):
    s, a, w = 0, .5, 1
    for i in range(o):
        n = max(0, 1 - abs(noise.noise(V((x, y, z + 3.1 * i))))) ** 2.2
        s += a * n * w
        w = min(1, n * 1.6)
        x, y, a = x * 2.1, y * 2.1, a * .5
    return s


def scene(samples, w, h, pct, sky=True, hazy=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, pct
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    wd = bpy.data.worlds.new('w')
    sc.world = wd
    wd.use_nodes = True
    nt = wd.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sx = nt.nodes.new('ShaderNodeSeparateXYZ')
    cr = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sx.inputs[0])
    nt.links.new(sx.outputs['Z'], cr.inputs[0])
    nt.links.new(cr.outputs[0], bg.inputs[0])
    e = cr.color_ramp.elements
    e[0].position, e[0].color = 0, (*lin('#FFC58A'), 1)
    e[1].position, e[1].color = 1, (*lin('#2F7FB4'), 1)
    for p, c in ((.10, '#FFD9AE'), (.24, '#BFE0D8'), (.5, '#5DB3CC')):
        q = e.new(p)
        q.color = (*lin(c), 1)
    bg.inputs[1].default_value = .85
    return sc


def sun(sc, rot, e, col, ang=1.0):
    l = bpy.data.lights.new('s', 'SUN')
    l.energy, l.color, l.angle = e, col, R(ang)
    o = bpy.data.objects.new('s', l)
    o.rotation_euler = [R(a) for a in rot]
    sc.collection.objects.link(o)


def camera(sc, loc, rot, lens):
    c = bpy.data.cameras.new('c')
    c.lens = lens
    c.clip_end = 5000
    o = bpy.data.objects.new('c', c)
    o.location, o.rotation_euler = loc, [R(a) for a in rot]
    sc.collection.objects.link(o)
    sc.camera = o


def hazemat(name, rough=.8, haze='#F3C9A2', near=90, far=620, amount=.8, trans=0):
    """Vertex colour material that fades into warm morning haze with distance."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    nt.links.new(a.outputs[0], b.inputs['Base Color'])
    last = b
    if trans:
        t = nt.nodes.new('ShaderNodeBsdfTranslucent')
        x = nt.nodes.new('ShaderNodeMixShader')
        x.inputs[0].default_value = trans
        nt.links.new(a.outputs[0], t.inputs[0])
        nt.links.new(b.outputs[0], x.inputs[1])
        nt.links.new(t.outputs[0], x.inputs[2])
        last = x
    cd = nt.nodes.new('ShaderNodeCameraData')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs[1].default_value, mr.inputs[2].default_value = near, far
    mr.inputs[3].default_value, mr.inputs[4].default_value = 0, amount
    nt.links.new(cd.outputs['View Distance'], mr.inputs[0])
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = (*lin(haze), 1)
    mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(mr.outputs[0], mx.inputs[0])
    nt.links.new(last.outputs[0], mx.inputs[1])
    nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs[0])
    return m


def mesh(name, v, f, c, m, sm=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in v], [], f)
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', [x for q in c for x in (*q, 1)])
    if sm:
        me.shade_smooth()
    me.materials.append(m)
    return me


def put(sc, me, loc=(0, 0, 0), rz=0, s=1, sx=None):
    o = bpy.data.objects.new(me.name, me)
    o.location, o.rotation_euler = loc, (0, 0, rz)
    o.scale = (sx or s, s, s)
    sc.collection.objects.link(o)
    return o


def go(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------- Lake Nakuru
def terrain(x0, x1, y0, y1, nx, ny, hf, cf, m, name):
    v, c, f = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny
            z = hf(x, y)
            v.append((x, y, z))
            c.append(cf(x, y, z))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            f.append((a, a + 1, a + nx + 2, a + nx + 1))
    return mesh(name, v, f, c, m)


def fever_tree(rnd, bark, leaf):
    """Yellow-barked acacia: forked trunk under flat, layered crowns."""
    g = Geo()
    yb, yd = lin('#C9B45A'), lin('#8E7C3B')
    crowns = []

    def branch(p, d, L, r, dep):
        pts = []
        for i in range(5):
            pts.append((p.copy(), r * (1 - .10 * i)))
            d = (d + V((rnd.uniform(-.14, .14), rnd.uniform(-.14, .14), .05))).normalized()
            p = p + d * (L / 4)
        g.tube('bark', pts, lambda t: mix(yb, yd, rnd.uniform(0, .5)), 7)
        if dep == 0:
            crowns.append(p)
            return
        n = 2 if dep < 3 else 3
        a0 = rnd.uniform(0, 2 * PI)
        for k in range(n):
            a = a0 + 2 * PI * k / n + rnd.uniform(-.4, .4)
            sp = rnd.uniform(.5, .85)
            branch(p, (d + V((math.cos(a) * sp, math.sin(a) * sp, .12))).normalized(), L * rnd.uniform(.66, .85), r * .62, dep - 1)
    branch(V((0, 0, -.2)), V((rnd.uniform(-.12, .12), 0, 1)).normalized(), 2.9, .24, 3)
    ga, gb, gc = lin('#3F6B2A'), lin('#7FA63C'), lin('#C3CB57')
    v, f, c = [], [], []
    for p in crowns:
        rr = rnd.uniform(1.15, 1.9)
        for k in range(420):
            a, q = rnd.uniform(0, 2 * PI), math.sqrt(rnd.random())
            z = rnd.uniform(-.22, .36) * (1.1 - q * .8)
            o = p + V((math.cos(a) * q * rr, math.sin(a) * q * rr, z + .15))
            s = rnd.uniform(.09, .19)
            u = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, .5))).normalized()
            w = u.cross(V((rnd.gauss(0, .5), rnd.gauss(0, .5), 1))).normalized()
            b = len(v)
            v += [o - u * s, o + w * s * .6, o + u * s, o - w * s * .6]
            f.append((b, b + 1, b + 2, b + 3))
            col = mix(mix(ga, gb, smooth(-.2, .25, z) * rnd.uniform(.6, 1.2)), gc, smooth(.15, .4, z) * rnd.uniform(0, .8))
            c += [col] * 4
    B = g.m['bark']
    return mesh('bark', *B, bark), mesh('leaf', v, f, c, leaf, False)


def lake(out, samples, pct):
    sc = scene(samples, 2600, 1300, pct)
    rnd = random.Random(11)
    sun(sc, (52, 0, 38), 3.3, (1, .84, .62))
    sun(sc, (-75, 0, -25), .3, (1, .66, .42))   # low sun: just enough for a glitter path
    camera(sc, (0, -12, 3.1), (89.0, 0, 0), 30)
    land = hazemat('land', .9)
    leaf = hazemat('leafm', .75, trans=.35)
    bark = hazemat('bark', .8)

    # water
    m = bpy.data.materials.new('water')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin('#2A8790'), 1)
    b.inputs['Roughness'].default_value = .12
    b.inputs['IOR'].default_value = 1.45
    b.inputs['Specular IOR Level'].default_value = .9
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (.32, 1.5, 1)
    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value = 1.4
    n1.inputs['Detail'].default_value = 5
    bp = nt.nodes.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = .30
    bp.inputs['Distance'].default_value = .10
    nt.links.new(tc.outputs['Object'], mp.inputs[0])
    nt.links.new(mp.outputs[0], n1.inputs['Vector'])
    nt.links.new(n1.outputs[0], bp.inputs['Height'])
    nt.links.new(bp.outputs[0], b.inputs['Normal'])
    put(sc, mesh('water', [(-900, -30, 0), (900, -30, 0), (900, 135, 0), (-900, 135, 0)], [(0, 1, 2, 3)], [(1, 1, 1)] * 4, m))

    grass, dry, soil, green = lin('#8FA548'), lin('#D9B665'), lin('#C79C6A'), lin('#4F7A35')

    def shore(x, y):
        s = 104 + 7 * noise.noise(V((x * .02, 0, 0))) + 2.4 * noise.noise(V((x * .11, 3, 0)))
        return smooth(s, s + 50, y) * 3.2 + (y - s) * .012 + .25 * fbm(x * .05, y * .05)

    def shorec(x, y, z):
        q = .5 + .8 * fbm(x * .045, y * .06, 4)
        c = mix(mix(grass, dry, q), green, smooth(.2, .7, fbm(x * .09, y * .09, 9)))
        return mix(lin('#F0D9BB'), c, smooth(.15, .85, z))   # white soda crust at the waterline
    put(sc, terrain(-170, 170, 92, 210, 260, 90, shore, shorec, land, 'shore'))

    def cliff(x, y):   # the Mau escarpment and Baboon Cliff
        q = (y - 230) / 190
        base = 30 + 18 * fbm(x * .0045, 2.2, 0, 3) + 16 * smooth(60, 260, x) + 12 * smooth(-120, -300, x)
        return base * smooth(0, .55, q + .10 * fbm(x * .013, y * .013)) * (1 + .22 * fbm(x * .02, y * .02, 5)) - 2

    def cliffc(x, y, z):
        c = mix(green, grass, .5 + fbm(x * .03, y * .03, 1))
        c = mix(c, lin('#3E6A38'), smooth(0, .5, fbm(x * .08, y * .08, 6)))
        return mix(c, lin('#B9835A'), smooth(.25, .6, ridged(x * .02, z * .06, 3) - .28) * smooth(10, 24, z) * .9)
    put(sc, terrain(-420, 420, 200, 460, 420, 120, cliff, cliffc, land, 'cliff'))

    def far(x, y):
        return 62 * smooth(560, 760, y) * (.72 + .55 * fbm(x * .0030, 8.8, 0, 4)) + 34 * math.exp(-((x + 210) / 150) ** 2) * smooth(560, 760, y)
    put(sc, terrain(-900, 900, 540, 800, 300, 40, far, lambda x, y, z: lin('#6B8A84'), hazemat('far', .9, '#E9B9A4', 200, 900, .92), 'far'))

    kinds = [fever_tree(rnd, bark, leaf) for _ in range(6)]
    for i in range(150):
        x = rnd.uniform(-125, 125)
        y = rnd.uniform(124, 200) if i > 34 else rnd.uniform(113, 124)
        if abs(noise.noise(V((x * .035, y * .02, 2)))) < .07:
            continue
        s = rnd.uniform(.85, 1.55)
        for me in kinds[i % 6]:
            put(sc, me, (x, y, shore(x, y) - .2), rnd.uniform(0, 6.28) if me.name.startswith('bark') else 0, s).rotation_euler = (0, 0, i * 1.7)
    # shrubs along the shore
    v, f, c = [], [], []
    for k in range(9000):
        x = rnd.uniform(-125, 125)
        y = rnd.uniform(108, 150)
        if fbm(x * .06, y * .06, 12) < .08:
            continue
        z = shore(x, y)
        if z < .5:
            continue
        o = V((x + rnd.gauss(0, .5), y, z + rnd.uniform(0, 1.0)))
        s = rnd.uniform(.25, .6)
        u = V((rnd.gauss(0, 1), rnd.gauss(0, .3), rnd.gauss(0, .8))).normalized()
        w = u.cross(V((0, 1, .3))).normalized()
        b = len(v)
        v += [o - u * s, o + w * s * .6, o + u * s, o - w * s * .6]
        f.append((b, b + 1, b + 2, b + 3))
        c += [mix(green, grass, rnd.random())] * 4
    put(sc, mesh('shrub', v, f, c, leaf, False))

    # the flock: real instances of the game's own flamingo
    fm = [hazemat('fl', .7, near=60, far=420)] * 1
    birds = []
    for neck, head, legs in ((F.FEED, -128, [(4, 0, 0), (-10, 4, 0)]), (F.STAND, -14, [(3, 0, 0), (-26, 52, -38)]), (F.STAND, -8, [(3, 0, 0), (-6, 4, 0)]), (F.FEED, -120, [(9, -2, 0), (-9, 6, 0)])):
        g = F.bird(dict(neck=neck, head=head, legs=legs))
        v, f, c = [], [], []
        for k, (a, b_, d) in g.m.items():
            n = len(v)
            v += a
            f += [tuple(q + n for q in p) for p in b_]
            c += [tuple(min(1, t * 1.15) for t in q) for q in d]
        birds.append(mesh('bird', v, f, c, fm[0]))
    for i in range(620):
        y = 34 + 66 * rnd.random() ** .55
        span = (y + 12) * .66
        x = rnd.uniform(-span, span)
        dens = noise.noise(V((x * .035, y * .06, 5))) + .35 * smooth(60, 95, y)
        if dens < .10:
            continue
        s = rnd.uniform(.9, 1.15)
        put(sc, birds[rnd.randrange(4)], (x, y, 1.12 * s), rnd.choice((0, PI)) + rnd.uniform(-.7, .7), s)

    # reeds framing the near corners
    v, f, c = [], [], []
    for side in (-1, 1):
        for k in range(520):
            x = side * (5.4 + abs(rnd.gauss(0, 1.5)) if side < 0 else 6.6 + abs(rnd.gauss(0, 1.6)))
            y = rnd.uniform(-3.5, 1.2) + abs(x) * .12
            H = rnd.uniform(.5, 1.9) * smooth(4.6, 8.2, abs(x))
            if H < .15:
                continue
            lean = V((rnd.gauss(-side * .12, .22), rnd.gauss(0, .15), 0))
            col = mix(lin('#5C7F33'), lin('#D8C467'), rnd.random() ** 1.4)
            b = len(v)
            for q in range(6):
                t = q / 5
                p = V((x, y, H * t)) + lean * (H * t * t)
                w = .028 * (1 - t * .92)
                v += [p - V((w, 0, 0)), p + V((w, 0, 0))]
                cc = mix(mix(lin('#2F4A24'), col, smooth(0, .5, t)), col, t)
                c += [cc, cc]
                if q:
                    f.append((b + 2 * q - 2, b + 2 * q - 1, b + 2 * q + 1, b + 2 * q))
    put(sc, mesh('reed', v, f, c, leaf, False))
    go(sc, f'{out}/lake.png')


# --------------------------------------------------------------------------- Mount Kenya above the clouds
def peak(out, samples, pct):
    sc = scene(samples, 1800, 900, pct)
    sun(sc, (58, 0, 62), 3.6, (1, .82, .62))
    sun(sc, (60, 0, -60), .7, (.55, .72, 1))
    camera(sc, (0, -300, 70), (93, 0, 0), 31)

    def h(x, y):
        r = math.hypot(x, y * .8)
        z = 70 * math.exp(-(r / 100) ** 1.1) + 18 * math.exp(-(r / 200) ** 2)
        for px, py, a, w in ((-13, 0, 38, 21), (13, 4, 33, 17), (44, -8, 25, 16), (-50, 6, 24, 18), (70, 10, 14, 18), (-88, 0, 12, 20)):   # Batian, Nelion, Lenana, Pigott
            z += a * math.exp(-(math.hypot(x - px, (y - py) * .8) / w) ** 1.25)
        k = 1 - smooth(20, 230, r)
        return z + (ridged(x * .021, y * .021, 1) - .42) * 52 * k + fbm(x * .11, y * .11, 3) * 4.5 * k

    def col(x, y, z):
        e = 1.2
        dx, dy = h(x + e, y) - h(x - e, y), h(x, y + e) - h(x, y - e)
        ny = 1 / math.sqrt(1 + (dx * dx + dy * dy) / (4 * e * e))
        rock = mix(lin('#4C4450'), lin('#8F7568'), .5 + fbm(x * .07, y * .07, z * .05))
        moor = mix(lin('#5F6B46'), lin('#7E7C50'), .5 + fbm(x * .05, y * .05))
        c = mix(moor, rock, smooth(34, 66, z + 14 * fbm(x * .04, y * .04, 2)))
        return mix(c, lin('#FBF7F6'), smooth(.36, .56, ny + .16 * fbm(x * .09, y * .09, 8)) * smooth(66, 98, z + 12 * fbm(x * .05, y * .05, 6)))
    put(sc, terrain(-260, 260, -130, 130, 560, 280, h, col, hazemat('pk', .85, '#C9B4C9', 250, 640, .55), 'peak'))
    go(sc, f'{out}/peak.png')


# --------------------------------------------------------------------------- volumetric clouds
def clouds(out, samples, pct):
    specs = [(1400, 620, 1, 60, 1.0), (1100, 520, 2, 48, .8), (900, 420, 3, 40, .62), (2400, 700, 4, 170, 2.0)]
    for idx, (w, h, seed, n, spread) in enumerate(specs):
        sc = scene(samples, w, h, pct)
        sc.cycles.volume_bounces = 5
        sc.cycles.volume_step_rate = 3
        bpy.context.scene.world.node_tree.nodes['Background'].inputs[1].default_value = 1.15
        sun(sc, (48, 0, 45), 5.2, (1, .88, .74), 3)
        rnd = random.Random(seed)
        aspect = w / h
        cam = bpy.data.cameras.new('c')
        cam.type = 'ORTHO'
        cam.ortho_scale = aspect * 4
        o = bpy.data.objects.new('c', cam)
        o.location, o.rotation_euler = (0, -30, .2), (R(90), 0, 0)
        sc.collection.objects.link(o)
        sc.camera = o
        hw = aspect * 2
        mb = bpy.data.metaballs.new('m')
        mb.resolution = mb.render_resolution = .11
        for i in range(n):
            x = rnd.gauss(0, .30) if idx < 3 else rnd.uniform(-1, 1)
            x = max(-.62, min(.62, x)) if idx < 3 else x * 1.2
            env = (1 - (x / .92) ** 2) if idx < 3 else .62 + .3 * noise.noise(V((x * 4, 0, 1)))
            r = rnd.uniform(.35, 1.0) * (.35 + .65 * env)
            e = mb.elements.new()
            e.co = (x * hw, rnd.uniform(-.7, .7), -1.05 + r * .55 + rnd.random() * 1.7 * max(0, env) ** 1.5 - (.5 if idx == 3 else 0))
            e.radius = r * 1.25
        mo = bpy.data.objects.new('m', mb)
        sc.collection.objects.link(mo)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(mo.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(mo)
        for v in me.vertices:      # billow the surface, flatten the base
            p = v.co
            d = 0
            a, f = .20, 1.7
            for k in range(4):
                d += a * (1 - 2 * abs(noise.noise(p * f + V((seed * 9, k * 5, 0)))))
                a, f = a * .5, f * 2.1
            v.co = p + v.normal * (d * (.25 + .75 * smooth(-1.2, -.3, p.z)))
        m = bpy.data.materials.new('cloud')
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.remove(nt.nodes['Principled BSDF'])
        vs = nt.nodes.new('ShaderNodeVolumeScatter')
        vs.inputs['Color'].default_value = (1, .985, .975, 1)
        vs.inputs['Anisotropy'].default_value = .25
        tc = nt.nodes.new('ShaderNodeTexCoord')
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = 2.6
        ns.inputs['Detail'].default_value = 5
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs[1].default_value, mr.inputs[2].default_value = .36, .62
        mr.inputs[3].default_value, mr.inputs[4].default_value = 3.5, 15
        nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
        nt.links.new(ns.outputs[0], mr.inputs[0])
        nt.links.new(mr.outputs[0], vs.inputs['Density'])
        nt.links.new(vs.outputs[0], nt.nodes['Material Output'].inputs['Volume'])
        me.materials.clear()
        me.materials.append(m)
        co = bpy.data.objects.new('cloud', me)
        rm = co.modifiers.new('r', 'REMESH')     # one watertight skin, so the volume has no holes
        rm.mode, rm.voxel_size = 'VOXEL', .05
        sc.collection.objects.link(co)
        go(sc, f'{out}/cloud{idx + 1}.png')


def moon(out, samples, pct):
    sc = scene(samples, 520, 520, pct)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = .12
    sun(sc, (50, 0, 40), 3.4, (1, .95, .86))
    camera(sc, (0, -10, 0), (90, 0, 0), 170)
    g = Geo()
    rnd = random.Random(3)
    cr = [(V((rnd.gauss(0, 1), -abs(rnd.gauss(0, 1)), rnd.gauss(0, 1))).normalized(), rnd.uniform(.04, .20) ** 1.2) for _ in range(90)]
    v, f, c = [], [], []
    n = 260
    for i in range(n + 1):
        for j in range(n + 1):
            a, b = PI * i / n, PI + PI * j / n
            p = V((math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)))
            d = .006 * fbm(p.x * 4, p.y * 4, p.z * 4)
            for q, r in cr:
                k = (p - q).length / r
                if k < 1.5:
                    d += r * .10 * ((k * k - 1) if k < 1 else 0) + r * .035 * math.exp(-((k - 1) / .18) ** 2)
            v.append(p * (1 + d))
            c.append(mix(lin('#E9DFD0'), lin('#A79FA6'), smooth(-.05, .5, fbm(p.x * 1.3, p.y * 1.3, p.z * 1.3 + 4))))
    for i in range(n):
        for j in range(n):
            a = i * (n + 1) + j
            f.append((a, a + 1, a + n + 2, a + n + 1))
    put(sc, mesh('moon', v, f, c, hazemat('mn', .95, amount=0)))
    go(sc, f'{out}/moon.png')


def props(out, samples, pct):
    """Loose feathers and a spinning KSh coin."""
    def ortho(sc, scale):
        cam = bpy.data.cameras.new('c')
        cam.type, cam.ortho_scale = 'ORTHO', scale
        o = bpy.data.objects.new('c', cam)
        o.location, o.rotation_euler = (0, -10, 0), (R(90), 0, 0)
        sc.collection.objects.link(o)
        sc.camera = o
    for i, (a, b, bend) in enumerate((('coral', 'blush', .25), ('hot', 'pink', -.3), ('crimson', 'coral', .45))):
        sc = scene(samples, 160, 160, 100)
        sun(sc, (42, 0, 32), 3, (1, .9, .76))
        ortho(sc, 1.25)
        g = Geo()
        g.feather(V((-.42, 0, -.34)), V((1, 0, .8)), V((.3, -1, .4)), 1.05, .17, F.C[a], F.C[b], bend=bend, nl=16)
        g.tube('plume', [(V((-.55, -.01, -.44)), .012), (V((-.42, -.015, -.34)), .014), (V((-.1, -.02, -.08 + bend * .05)), .009)], lin('#FFF1E6'), 8)
        put(sc, mesh('f', *g.m['plume'], hazemat('f', .6, amount=0, trans=.3)))
        go(sc, f'{out}/feather{i + 1}.png')
    for i in range(10):
        sc = scene(samples, 160, 160, 100)
        sun(sc, (42, 0, 32), 4, (1, .9, .76))
        ortho(sc, 2.3)
        m = bpy.data.materials.new('gold')
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*lin('#FFC23D'), 1)
        b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value = .75, .28
        prof = [(0, .07), (.76, .07), (.80, .12), (.96, .12), (1, .08), (1, -.08), (.96, -.12), (.80, -.12), (.76, -.07), (0, -.07)]
        g = Geo()
        g.grid('coin', [[V((r * math.cos(q), y, r * math.sin(q))) for q in (2 * PI * j / 64 for j in range(64))] for r, y in prof], lambda *_: (1, 1, 1), True)
        o = put(sc, mesh('coin', *g.m['coin'], m, False), rz=PI * i / 10)
        for side in (0, PI):
            t = bpy.data.curves.new('t', 'FONT')
            t.body, t.align_x, t.align_y, t.size, t.extrude, t.bevel_depth, t.offset = 'KSh', 'CENTER', 'CENTER', .66, .03, .008, .018
            t.materials.append(m)
            to = bpy.data.objects.new('t', t)
            to.rotation_euler = (R(90), 0, side)
            to.location = (0, -.085 if side == 0 else .085, 0)
            to.parent = o
            sc.collection.objects.link(to)
        go(sc, f'{out}/coin{i:02d}.png')


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)

    def opt(k, d):
        return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    s, p = int(opt('--samples', 64)), int(opt('--pct', 100))
    for k in opt('--only', 'lake,peak,cloud,moon,props').split(','):
        dict(lake=lake, peak=peak, cloud=clouds, moon=moon, props=props)[k](out, s, p)
