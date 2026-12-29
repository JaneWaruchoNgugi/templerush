"""Flamingo Flight: procedural flamingo model, poses and sprite renders (Blender / bpy, Cycles).

  python flamingo.py <out_dir> [--only name,name] [--samples N] [--frames 0,4,8]

The bird is rebuilt from scratch for every frame from a small pose dictionary, so body, plumage,
lighting and scale are identical in every animation. +X is the bird's forward, +Z is up.
"""
import bpy, math, os, random, sys
from mathutils import Vector as V, Matrix

PI = math.pi
R = math.radians


def lin(h):
    h = h.lstrip('#')
    return tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4)
                 for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


C = {k: lin(v) for k, v in dict(
    blush='#FFC9C4', pink='#FF9C9F', coral='#FF6B74', hot='#F43D58', crimson='#C81E42', black='#1B1420', ink='#3A2331',
    leg='#F0566A', joint='#C22B4B', beak='#FFD9CF', beakmid='#F2718A', beaktip='#17101A',
    eye='#FFF4DC', iris='#F5A21B', pupil='#120A12').items()}


def mix(a, b, t):
    t = max(0, min(1, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Geo:
    """Accumulates coloured geometry, one mesh per material."""
    def __init__(self):
        self.m = {}

    def part(self, name):
        return self.m.setdefault(name, ([], [], []))

    def grid(self, name, rows, cols_fn, closed=False):
        v, f, c = self.part(name)
        base = len(v)
        n = len(rows[0])
        for i, r in enumerate(rows):
            for j, p in enumerate(r):
                v.append(p)
                c.append(cols_fn(i, j))
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                f.append((base + i * n + j, base + i * n + k, base + (i + 1) * n + k, base + (i + 1) * n + j))

    def sphere(self, name, p, r, col, seg=20):
        rows = []
        for i in range(seg // 2 + 1):
            a = PI * i / (seg // 2)
            rows.append([V(p) + V((r * math.sin(a) * math.cos(b), r * math.sin(a) * math.sin(b), r * math.cos(a)))
                         for b in (2 * PI * j / seg for j in range(seg))])
        self.grid(name, rows, lambda i, j: col, True)

    def tube(self, name, pts, col, seg=12):
        """pts: list of (Vector, radius)."""
        rows = []
        for i, (p, r) in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized()
            s = t.cross(V((0, 1, 0)))
            s = s.normalized() if s.length > 1e-3 else V((1, 0, 0))
            b = t.cross(s)
            rows.append([p + (s * math.cos(a) + b * math.sin(a)) * r for a in (2 * PI * j / seg for j in range(seg))])
        self.grid(name, rows, (lambda i, j: col(i / (len(pts) - 1))) if callable(col) else (lambda i, j: col), True)

    def feather(self, p, d, n, L, W, c0, c1, bend=.1, cup=.18, name='plume', nl=7):
        """A curved vane: p root, d direction, n surface normal."""
        d = d.normalized()
        n = (n - d * n.dot(d)).normalized()
        w = d.cross(n)
        rows = []
        for i in range(nl + 1):
            l = i / nl
            prof = (.4 + .6 * math.sin(min(1, l / .5) * PI / 2)) if l < .5 else math.sqrt(max(0, 1 - ((l - .5) / .5) ** 2.6))
            prof = max(prof, .03)
            q = p + d * (L * l) + n * (bend * L * l * l)
            rows.append([q + w * (W * prof * s) - n * (cup * W * s * s * prof) for s in (-1, -.5, 0, .5, 1)])
        self.grid(name, rows, lambda i, j: mix(mix(c0, c1, (i / nl) ** 1.3), c1, .35 * abs(j - 2) / 2))


def catmull(P, n):
    """Interpolate tuples through control points; n samples per segment."""
    out = []
    Q = [P[0]] + list(P) + [P[-1]]
    for i in range(1, len(Q) - 2):
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(Q[i - 1], Q[i], Q[i + 1], Q[i + 2])))
    out.append(tuple(P[-1]))
    return out


# ---------------------------------------------------------------- the bird
BODY = [(-.66, .10, .035, .04), (-.50, .08, .12, .13), (-.27, .03, .215, .21), (-.02, 0, .262, .245),
        (.22, .015, .235, .215), (.38, .06, .165, .15)]


def bird(pose):
    """pose keys: neck [(x,z)...] control points ending at the head, head (deg pitch), wing (None = folded, or
    dict flap/fold), legs [(hip->ankle deg, ankle->foot deg, toe deg)]*2, blink, pitch, ruffle."""
    g = Geo()
    rnd = random.Random(7)
    pit = Matrix.Rotation(-R(pose.get('pitch', 0)), 3, 'Y')
    body = []
    for x, z, h, w in BODY:
        p = pit @ V((x, 0, z))
        body.append((p.x, p.z, h * pose.get('breath', 1), w))
    neck = pose['neck']
    nn = len(neck)
    ctrl = body + [(x, z, r, r) for (x, z), r in zip(neck, [.115, .083] + [.066] * (nn - 3) + [.074])]
    # head bulb continues along the head direction
    hd = V((math.cos(R(pose['head'])), 0, math.sin(R(pose['head']))))
    hp = V((neck[-1][0], 0, neck[-1][1]))
    for dist, h, w in ((.10, .112, .098), (.20, .118, .100), (.29, .082, .072)):
        q = hp + hd * dist
        ctrl.append((q.x, q.z, h, w))
    S = 9
    sp = catmull(ctrl, S)
    N = len(sp)
    seg = 28
    rows, frames = [], []
    for i, (x, z, h, w) in enumerate(sp):
        a, b = sp[max(i - 1, 0)], sp[min(i + 1, N - 1)]
        t = V((b[0] - a[0], 0, b[1] - a[1])).normalized()
        u = V((-t.z, 0, t.x))
        frames.append((V((x, 0, z)), t, u, h, w))
        rows.append([V((x, 0, z)) + u * (h * math.cos(q)) + V((0, 1, 0)) * (w * math.sin(q)) for q in (2 * PI * j / seg for j in range(seg))])
    nb = (len(body) - 1) * S

    def pcol(i, q):
        up = .5 + .5 * math.cos(q)
        if i <= nb:
            return mix(mix(C['blush'], C['pink'], up * .8 + .1), C['coral'], .35 * smooth(.6, 1, i / nb))
        k = (i - nb) / (N - nb)
        return mix(mix(C['pink'], C['coral'], .25 + .4 * up), C['coral'], .7 * smooth(.45, .95, k))

    g.grid('skin', rows, lambda i, j: pcol(i, 2 * PI * j / seg), True)
    # plumage scales over body and lower neck
    i = 3.0
    row = 0
    end = nb + S * 3.2
    while i < end:
        k = int(i)
        p, t, u, h, w = frames[k]
        big = 1 - smooth(nb * .8, nb + S * 1.6, i)
        L = .05 + .115 * big
        cnt = max(9, int(2 * PI * max(h, w) / (L * .42)))
        for j in range(cnt):
            q = 2 * PI * (j + .5 * (row % 2)) / cnt + rnd.uniform(-.05, .05)
            nrm = (u * (math.cos(q) / h) + V((0, 1, 0)) * (math.sin(q) / w)).normalized()
            pos = p + u * (h * math.cos(q)) + V((0, 1, 0)) * (w * math.sin(q)) - nrm * .012
            c = pcol(k, q)
            c = mix(c, C['coral'], rnd.uniform(0, .18))
            r = pose.get('ruffle', 0)
            p2, _, u2, h2, w2 = frames[max(k - 3, 0)]   # follow the surface towards the tail
            back = (p2 + u2 * (h2 * math.cos(q)) + V((0, 1, 0)) * (w2 * math.sin(q)) - pos).normalized()
            g.feather(pos, back + nrm * (.12 + .35 * r), nrm, L * rnd.uniform(.9, 1.15), L * .36,
                      mix(c, C['coral'], .3), mix(c, C['blush'], .6), bend=-.05, nl=5)
        i += 1.25 if big > .5 else .85
        row += 1
    # tail fan
    p, t, u, h, w = frames[3]
    for j in range(9):
        s = (j - 4) / 4
        g.feather(p + V((0, s * .05, .01)), -t + V((0, s * .5, -.12)), u, .30 - .05 * abs(s), .055, C['pink'], C['blush'], bend=-.1)

    # ------------------------------------------------------------ beak: down-bent, rose with a black tip
    f = hp + hd * .235
    up = V((-hd.z, 0, hd.x))
    P = [(0, .0, .074, .060), (.075, -.003, .062, .050), (.15, -.028, .053, .043), (.215, -.082, .046, .037), (.255, -.15, .032, .027), (.265, -.205, .010, .010)]
    bs = catmull(P, 6)
    rows = []
    for i, (a, b, h, w) in enumerate(bs):
        a0, a1 = bs[max(i - 1, 0)], bs[min(i + 1, len(bs) - 1)]
        t = (hd * (a1[0] - a0[0]) + up * (a1[1] - a0[1])).normalized()
        n = V((-t.z, 0, t.x))
        c = f + hd * a + up * b
        rows.append([c + n * (h * math.cos(q)) + V((0, w * math.sin(q), 0)) for q in (2 * PI * j / 24 for j in range(24))])
    nbk = len(rows)
    g.grid('gloss', rows, lambda i, j: mix(mix(C['beak'], C['beakmid'], smooth(.0, .45, i / nbk)), C['beaktip'], smooth(.50, .58, i / nbk)), True)
    for sgn in (-1, 1):   # smile line
        pts = []
        for i in range(2, nbk - 6):
            a, b, h, w = bs[i]
            pts.append((f + hd * a + up * (b - h * .22) + V((0, sgn * w * .965, 0)), .0055))
        g.tube('gloss', pts, C['ink'], 6)
        # eyes
        e = hp + hd * .185 + up * .035 + V((0, sgn * .072, 0))
        bl = pose.get('blink', 0)
        out = V((0, sgn, 0))
        fwd = (out * .92 + hd * .38 + up * .08).normalized()
        if bl < .5:
            g.sphere('gloss', e, .050, C['eye'])
            g.sphere('gloss', e + fwd * .0125, .0410, C['iris'])
            g.sphere('gloss', e + fwd * .0205, .0345, C['pupil'])
            g.sphere('glow', e + fwd * .050 + up * .016 + hd * .006, .0095, (1, 1, 1), 10)
        # lid
        lid = []
        for a in range(0, 13):
            q = PI * a / 12
            lid.append((e + (hd * math.cos(q) * .050 + up * (math.sin(q) * (.045 if bl < .5 else -.016))) + out * (.012 + .018 * math.sin(q)), .0085 if bl < .5 else .008))
        g.tube('skin' if bl < .5 else 'gloss', lid, C['crimson'], 8)

    # ------------------------------------------------------------ legs
    for sgn, (a1, a2, toe) in zip((-1, 1), pose['legs']):
        hip = pit @ V((-.10, sgn * .085, -.17))
        k = hip + V((math.sin(R(a1)), 0, -math.cos(R(a1)))) * .56
        ft = k + V((math.sin(R(a2)), 0, -math.cos(R(a2)))) * .64
        g.tube('gloss', [(hip, .060), (hip.lerp(k, .2), .046), (hip.lerp(k, .45), .030), (hip.lerp(k, .88), .025), (k, .036),
                         (k.lerp(ft, .1), .026), (k.lerp(ft, .5), .021), (k.lerp(ft, .93), .022), (ft, .026)],
               lambda s: mix(C['leg'], C['joint'], max(smooth(.12, 0, abs(s - .5)), smooth(.9, 1, s))), 12)
        for j in range(12):  # thigh fluff
            q = 2 * PI * j / 12
            o = V((math.cos(q), math.sin(q), 0))
            g.feather(hip + o * .045, (k - hip).normalized() + o * .12, o, .2, .05, C['pink'], C['blush'], bend=-.12)
        td = V((math.cos(R(toe)), 0, math.sin(R(toe))))
        tn = V((-td.z, 0, td.x))
        tips = [ft + td * .20 * math.cos(q) + V((0, 1, 0)) * .20 * math.sin(q) for q in (-.62, 0, .62)]
        web = [[ft, ft, ft, ft, ft]]
        for s in (.4, .8, 1):
            web.append([ft.lerp(tips[0], s), ft.lerp(tips[0].lerp(tips[1], .5), s * .88), ft.lerp(tips[1], s), ft.lerp(tips[1].lerp(tips[2], .5), s * .88), ft.lerp(tips[2], s)])
        g.grid('gloss', web, lambda i, j: C['leg'])
        for tp in tips:
            g.tube('gloss', [(ft, .024), (ft.lerp(tp, .5), .016), (tp, .009)], C['joint'], 8)
        g.tube('gloss', [(ft, .018), (ft - td * .07, .007)], C['joint'], 8)

    # ------------------------------------------------------------ wings
    for sgn in (-1, 1):
        if pose.get('wing') is None:
            folded(g, sgn, pit, rnd, pose)
        else:
            wing(g, sgn, pit, pose['wing'], rnd)
    return g


def folded(g, sgn, pit, rnd, pose):
    """Closed wing lying on the flank: black primary tips under rows of coral coverts and long tertials."""
    def surf(x, a):
        k = max(0, 1 - ((x + .04) / .50) ** 2)
        return pit @ V((x, sgn * (.255 * math.sin(a) * math.sqrt(k) + .02), .02 + .262 * math.cos(a) * math.sqrt(k)))

    def nrm(a):
        return pit @ V((0, sgn * math.sin(a), math.cos(a)))
    back = pit @ V((-1, 0, -.16))
    for j in range(6):
        g.feather(surf(-.28, R(50 + j * 7)), back + V((0, -sgn * .16, -.05 * j)), nrm(R(70)), .46 - .03 * j, .042, C['ink'], C['black'], bend=-.05)
    rows = [(-.31, .34, .058, 'coral', 'pink'), (-.23, .30, .056, 'coral', 'pink'), (-.15, .26, .054, 'hot', 'coral'), (-.07, .23, .05, 'hot', 'coral'),
            (.01, .20, .047, 'hot', 'coral'), (.09, .175, .043, 'coral', 'pink'), (.16, .15, .040, 'coral', 'pink'), (.23, .13, .037, 'coral', 'pink'), (.30, .11, .034, 'coral', 'pink')]
    for r, (x, L, W, c0, c1) in enumerate(rows):
        n = 11
        for j in range(n):
            a = R(20 + (92 * (j + .5 * (r % 2)) / n))
            m = nrm(a)
            g.feather(surf(x, a) + m * (.012 + .0028 * r), back + m * .05 + V((0, 0, .10 - .012 * j)), m, L * rnd.uniform(.85, 1.15), W,
                      mix(C[c0], C['coral'], rnd.uniform(0, .6)), mix(C[c1], C['coral'], rnd.uniform(0, .7)), bend=-.08)


def wing(g, sgn, pit, w, rnd):
    """Open wing. w: th1/th2/th3 elevation (deg) of arm, forearm, hand; fold 0 open .. 1 tucked; twist (deg)."""
    fold = w['fold']

    def dirn(th, sweep):  # sweep > 0 points back
        c = math.cos(R(sweep))
        return pit @ V((-math.sin(R(sweep)), sgn * c * math.cos(R(th)), c * math.sin(R(th))))

    def norm(th):
        tw = R(w.get('twist', 0))
        v = V((0, -sgn * math.sin(R(th)), math.cos(R(th))))
        return pit @ (v * math.cos(tw) + V((1, 0, 0)) * math.sin(tw))
    s = pit @ V((.15, sgn * .16, .10))
    e = s + dirn(w['th1'], 14 + 30 * fold) * .44
    h = e + dirn(w['th2'], -16 - 26 * fold) * .62
    t = h + dirn(w['th3'], 22 + 44 * fold) * .42
    bones = [(s, w['th1']), (e, w['th2']), (h, w['th3']), (t, w['th3'])]

    def at(u):  # 0..3 along bones
        i = min(2, int(u))
        q = u - i
        return bones[i][0].lerp(bones[i + 1][0], q), bones[i][1] + (bones[i + 1][1] - bones[i][1]) * q
    g.tube('skin', [(s, .075), (s.lerp(e, .5), .060), (e, .052), (e.lerp(h, .5), .042), (h, .040), (h.lerp(t, .5), .026), (t, .012)], C['coral'], 12)
    back = pit @ V((-1, 0, -.02))
    # flight feathers: secondaries then primaries
    n2, n1 = 17, 11
    for j in range(n2 + n1):
        if j < n2:
            u = .12 + 1.86 * j / n2
            L = .48 + .06 * math.sin(j / n2 * PI)
            sp = .04 + .16 * j / n2
        else:
            q = (j - n2) / (n1 - 1)
            u = 2.0 + .98 * q
            L = .56 + .34 * math.sin(q * PI * .62)
            sp = .2 + 1.75 * q ** 1.25
        p, th = at(u)
        out = dirn(th, 4 + 38 * fold)
        n = norm(th)
        d = (back + out * sp * (1 - .45 * fold)).normalized()
        lag = w.get('lag', 0)
        c = C['black'] if j > 2 else C['ink']
        g.feather(p - n * .004 * (j % 3), d + n * lag * .3, n, L, .062 if j < n2 else .054, mix(c, C['crimson'], .25), c, bend=lag * (.35 if j < n2 else .6), cup=.12, nl=9)
    # coverts on both faces, in overlapping rows
    for face in (1, -1):
        for r, (off, L, W, c0, c1, m) in enumerate([(.015, .33, .053, 'crimson', 'hot', 30), (.0, .245, .050, 'hot', 'coral', 32), (-.01, .18, .045, 'coral', 'pink', 34), (-.03, .125, .040, 'pink', 'blush', 34)]):
            for j in range(m):
                u = .03 + 2.93 * (j + .5 * (r % 2)) / m
                p, th = at(u)
                q = smooth(2, 3, u)
                out = dirn(th, 4 + 38 * fold)
                n = norm(th) * face
                sp = .05 + .1 * u + 1.5 * q ** 1.4
                d = (back + out * sp * (1 - .45 * fold)).normalized()
                sc = 1 - .28 * q
                lag = w.get('lag', 0) * face
                g.feather(p - back * -off + n * (.010 + .011 * r), d + n * lag * .25 + n * .02, n, L * sc * rnd.uniform(.92, 1.08), W * sc,
                          mix(C[c0], C[c1], rnd.uniform(0, .35)), C[c1], bend=lag * .25 - .04, cup=.15, nl=5)
    # scapulars hide the shoulder joint
    for j in range(16):
        q = j / 15
        p = s.lerp(e, q * .7) + norm(w['th1']) * .05 + pit @ V((.05 - .12 * (j % 3) / 2, -sgn * .05, .0))
        g.feather(p, back + dirn(w['th1'], 0) * .15, norm(w['th1'] * .6), .24, .05, C['coral'], C['pink'], bend=-.12)


# ---------------------------------------------------------------- poses
STAND = [(.50, .20), (.62, .36), (.55, .56), (.44, .76), (.48, .97), (.60, 1.09)]
FEED = [(.52, .10), (.68, .06), (.80, -.14), (.85, -.46), (.83, -.80), (.85, -1.02)]
RUN = [(.51, .18), (.68, .32), (.86, .46), (1.06, .57), (1.26, .64), (1.44, .68)]
FLY = [(.52, .10), (.70, .14), (.92, .155), (1.15, .145), (1.38, .13), (1.58, .13)]


def lerp_pts(a, b, t):
    return [(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) for (x0, z0), (x1, z1) in zip(a, b)]


def flap(ph, amp=1.0):
    """ph 0..1; 0 = top of stroke. Tip lags the shoulder; the wing tucks on the way up."""
    def el(p, a, mid):
        p = p % 1
        # downstroke takes 55% of the beat
        q = p / .55 * .5 if p < .55 else .5 + (p - .55) / .45 * .5
        return mid + a * math.cos(2 * PI * q)
    up = max(0, -math.sin(2 * PI * (ph - .04)))
    return dict(th1=el(ph, 42 * amp, 14), th2=el(ph - .05, 46 * amp, 8), th3=el(ph - .12, 56 * amp, 2),
                fold=.75 * up ** 1.3, twist=8 * math.sin(2 * PI * ph), lag=.55 * amp * math.sin(2 * PI * (ph - .04)))


def lerp_t(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def lerp_d(a, b, t):
    return {k: a[k] + (b[k] - a[k]) * t for k in a}


def anims():
    A = {}
    n = 16
    A['idle'] = dict(size=(440, 580), c=(.12, 0, -.07), yaw=-24, fps=10, f=[dict(
        neck=[(x + .02 * math.sin(2 * PI * i / n - k * .35) * k / 5, z + .012 * math.sin(2 * PI * i / n) * k / 5) for k, (x, z) in enumerate(STAND)],
        head=-14 + 3 * math.sin(2 * PI * i / n), breath=1 + .018 * math.sin(2 * PI * i / n), blink=1 if i == 11 else 0,
        legs=[(3, 0, 0), (-26, 52, -38)] ) for i in range(n)])
    A['ready'] = dict(size=(760, 700), c=(.30, 0, .10), yaw=-24, fps=14, f=[])   # stretches its wings, then leans into the run
    for i in range(12):
        up, go = math.sin(PI * (min(i, 9) + 1) / 13), smooth(5, 11.5, i)
        stretch = dict(th1=38 * up + 8, th2=44 * up, th3=30 * up + 6 * math.sin(i * 2.4), fold=1 - .95 * up, twist=0, lag=0)
        A['ready']['f'].append(dict(
            neck=lerp_pts(STAND, RUN, go), head=-14 + 20 * go, pitch=10 * go, ruffle=.5 * up * (1 - go),
            legs=[(3 + 13 * go, 2 * go, -4 * go), lerp_t((-26, 52, -38), (-2, 2, 0), smooth(0, 3, i))],
            wing=lerp_d(stretch, flap(0, .85), go)))
    f = []
    for i in range(12):
        q = 2 * PI * i / 12
        legs = []
        for o in (0, PI):
            s = math.sin(q + o)
            lift = max(0, math.cos(q + o))
            legs.append((26 * s + 16 * lift, 26 * s - 62 * lift, -10 - 45 * lift))
        f.append(dict(neck=[(x, z + .015 * math.sin(2 * q) * k / 5) for k, (x, z) in enumerate(RUN)], head=6, pitch=10, legs=legs, wing=flap(i / 12, .85)))
    A['run'] = dict(size=(760, 760), c=(.30, 0, .10), yaw=-24, fps=20, f=f)
    n = 16

    def flying(i, amp=1.0, pitch=4):
        b = math.sin(2 * PI * (i / n - .1))
        return dict(neck=[(x, z + (-.030 * b) * (k / 5) ** 1.2 + math.tan(R(pitch)) * .0) for k, (x, z) in enumerate(FLY)], head=2 + 3 * b, pitch=pitch,
                    legs=[(-86 + 2 * b, -87 + 3 * b, -98), (-83 + 2 * b, -84 + 3 * b, -96)], wing=flap(i / n, amp))
    A['fly'] = dict(size=(800, 880), c=(.22, 0, .06), yaw=-24, fps=20, f=[flying(i) for i in range(n)])
    A['glide'] = dict(size=(800, 720), c=(.22, 0, .06), yaw=-24, fps=10, f=[dict(flying(i), wing=dict(
        th1=20 + 2 * math.sin(2 * PI * i / 8), th2=12 + 3 * math.sin(2 * PI * i / 8 - .5), th3=8 + 5 * math.sin(2 * PI * i / 8 - 1), fold=0, twist=2, lag=.10 + .05 * math.sin(2 * PI * i / 8))) for i in (range(8))])
    A['lift'] = dict(size=(800, 800), c=(.22, 0, .06), yaw=-24, fps=20, f=[])     # run -> fly, wings keep beating
    for i in range(10):
        t = smooth(-1, 10, i)
        to = flying(i)
        A['lift']['f'].append(dict(to, neck=lerp_pts(RUN, to['neck'], t), head=6 + (to['head'] - 6) * t, pitch=10 - 6 * t, wing=flap(i / n, .85 + .15 * t),
                                   legs=[lerp_t((10, -30, -40), to['legs'][0], smooth(-1, 8, i)), lerp_t((-20, -45, -30), to['legs'][1], smooth(-1, 6, i))]))
    A['land'] = dict(size=(800, 760), c=(.22, 0, -.02), yaw=-24, fps=20, f=[])    # glide -> stand: flare, touch down, fold
    for i in range(12):
        t, fl = smooth(-.5, 10, i), math.sin(PI * min(1, (i + 1) / 11))
        fold = smooth(5, 11, i)
        fr = flying(0)
        A['land']['f'].append(dict(neck=lerp_pts(FLY, STAND, t), head=2 - 16 * t, pitch=4 + 12 * fl,
                                   legs=[lerp_t(fr['legs'][0], (3, 0, 0), smooth(-1, 7, i)), lerp_t(fr['legs'][1], (-26, 52, -38), smooth(0, 11, i))],
                                   wing=dict(th1=20 + 34 * fl - 10 * fold, th2=12 + 36 * fl - 8 * fold, th3=8 + 30 * fl - 6 * fold, fold=fold, twist=2 - 12 * fl, lag=.1 + .3 * fl * (1 - fold)))) 
    A['away'] = dict(size=(860, 760), c=(-.1, 0, .12), yaw=52, roll=0, fps=24, f=[flying(i, 1.1, 14) for i in range(n)])
    A['flock'] = dict(size=(210, 250), c=(.22, 0, .08), yaw=-12, fps=14, scale=52, f=[flying(i * 2) for i in range(8)])
    A['wader'] = dict(size=(240, 210), c=(.12, 0, -.45), yaw=-24, fps=5, scale=105, f=[dict(
        neck=[(x + .02 * math.sin(2 * PI * i / 8 - k * .4) * k / 5, z) for k, (x, z) in enumerate(FEED)], head=-128 + 5 * math.sin(2 * PI * i / 8),
        legs=[(4, 0, 0), (-10, 4, 0)]) for i in range(8)])
    return A


# ---------------------------------------------------------------- scene and render
def material(name, rough, coat=0, sheen=0, emit=0, trans=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Sheen Weight'].default_value = sheen
    if emit:
        b.inputs['Emission Strength'].default_value = emit
        b.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    if trans:  # light glowing through feather vanes
        t = nt.nodes.new('ShaderNodeBsdfTranslucent')
        x = nt.nodes.new('ShaderNodeMixShader')
        x.inputs[0].default_value = trans
        nt.links.new(a.outputs['Color'], t.inputs['Color'])
        nt.links.new(b.outputs[0], x.inputs[1])
        nt.links.new(t.outputs[0], x.inputs[2])
        nt.links.new(x.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return m


def setup(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 5
    sc.render.film_transparent = True
    sc.render.use_persistent_data = False
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, 1.0, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .55

    def sun(rot, e, col, ang=.25):
        l = bpy.data.lights.new('s', 'SUN')
        l.energy, l.color, l.angle = e, col, ang
        o = bpy.data.objects.new('s', l)
        o.rotation_euler = [R(a) for a in rot]
        sc.collection.objects.link(o)
    sun((42, 0, 32), 3.1, (1, .90, .76))          # warm key, upper right, in front
    sun((-62, 0, -20), 2.6, (1, .70, .62), .1)    # rim from behind
    sun((160, 0, 10), .55, (.55, .75, 1))         # bounce off the lake
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    return sc, co, dict(skin=material('skin', .7, sheen=.4), plume=material('plume', .62, sheen=.35, trans=.22),
                        gloss=material('gloss', .28, coat=.5), glow=material('glow', .3, emit=3))


def render(sc, cam, mats, g, a, path):
    objs = []
    for k, (v, f, c) in g.m.items():
        me = bpy.data.meshes.new(k)
        me.from_pydata([tuple(p) for p in v], [], f)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', [x for q in c for x in (*q, 1)])
        me.shade_smooth()
        me.materials.append(mats[k])
        o = bpy.data.objects.new(k, me)
        o.rotation_euler = (0, 0, R(a.get('yaw', 0)))
        sc.collection.objects.link(o)
        objs.append(o)
    w, h = a['size']
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    cam.data.ortho_scale = max(w, h) / a.get('scale', 200)
    el = R(9)
    c = Matrix.Rotation(R(a.get('yaw', 0)), 3, 'Z') @ V(a['c'])
    cam.location = c + V((0, -12 * math.cos(el), 12 * math.sin(el)))
    cam.rotation_euler = (PI / 2 - el, 0, 0)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)


if __name__ == '__main__':
    out = sys.argv[1]

    def opt(k, d=None):
        return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    only = opt('--only')
    fr = opt('--frames')
    sc, cam, mats = setup(int(opt('--samples', 48)))
    for name, a in anims().items():
        if only and name not in only.split(','):
            continue
        os.makedirs(f'{out}/{name}', exist_ok=True)
        for i, p in enumerate(a['f']):
            if fr and str(i) not in fr.split(','):
                continue
            render(sc, cam, mats, bird(p), a, f'{out}/{name}/{i:02d}.png')
