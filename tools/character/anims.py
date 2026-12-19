"""Temple Rush explorer: animation poses, render driver, sheet packing and metadata.

python anims.py --out DIR [--only idle,falling] [--refs] [--samples 48] [--preview]
"""
import sys, os, json, math, copy, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_explorer as B

PI2 = 2 * math.pi
sin, cos = math.sin, math.cos

FRAME = 512          # sprite frame size (px)
ORTHO = 2.6          # metres covered by one frame (identical for every sheet -> identical scale)
CENTER_Z = 1.10      # camera centre height (character space)
YAW = 52.0           # game camera: three-quarter view facing screen-right

# ----------------------------------------------------------------------------- pose helpers
HIP_R = dict(fwd=-14, out=42, twist=88, elbow=84, wrist=10)     # hand on hip (right arm)
HIP_L = dict(fwd=-14, out=42, twist=88, elbow=84, wrist=10)
STANCE_L = dict(ik=(0.115, 0.000, 0.088), toe=0, twist=8)
STANCE_R = dict(ik=(-0.110, 0.035, 0.088), toe=0, twist=10)

def P(**kw):
    p = copy.deepcopy(B.BASE)
    p['leg_L'] = copy.deepcopy(STANCE_L); p['leg_R'] = copy.deepcopy(STANCE_R)
    p['root_loc'] = (0, 0, -0.014)
    for k, v in kw.items():
        if k in ('arm_L', 'arm_R'):
            p[k] = {**p[k], **v}
        else:
            p[k] = copy.deepcopy(v)
    return p

def ik(x, y, z=0.088, toe=0, twist=8):
    return dict(ik=(x, y, z), toe=toe, twist=twist)

def fk(fwd=0, out=4, knee=0, ankle=0, twist=0):
    return dict(fwd=fwd, out=out, knee=knee, ankle=ankle, twist=twist)

def ease(t):
    return t * t * (3 - 2 * t)

def keyed(keys, t):
    """keys: list of (time, pose). Smoothstep between neighbouring resolved keys."""
    for (ta, pa), (tb, pb) in zip(keys, keys[1:]):
        if ta <= t <= tb:
            u = 0 if tb == ta else (t - ta) / (tb - ta)
            ra, rb = B.resolve(pa), B.resolve(pb)
            # both grounded: interpolate the foot targets so feet never slide or sink
            for s in ('L', 'R'):
                la, lb = pa['leg_' + s], pb['leg_' + s]
                if 'ik' in la and 'ik' in lb:
                    pass
            q = B.blend(ra, rb, ease(u))
            mix = dict(pa)
            for k in q:
                if not k.startswith('legfk_'):
                    mix[k] = q[k]
            for s in ('L', 'R'):
                la, lb = pa['leg_' + s], pb['leg_' + s]
                if 'ik' in la and 'ik' in lb:
                    mix['leg_' + s] = B.lerp(la, lb, ease(u))
                else:
                    mix['leg_' + s] = None
            res = B.resolve({**mix, **{('leg_' + s): (mix['leg_' + s] or fk()) for s in ('L', 'R')}})
            for s in ('L', 'R'):
                if mix['leg_' + s] is None:
                    res['legfk_' + s] = q['legfk_' + s]
            res['mouth'] = pa['mouth'] if u < 0.5 else pb['mouth']
            res['compass_hand'] = pa['compass_hand'] if u < 0.5 else pb['compass_hand']
            return res
    return B.resolve(keys[-1][1])

# ----------------------------------------------------------------------------- animations
def idle(i, n):
    p = PI2 * i / n
    return B.resolve(P(
        root_loc=(0.012 * sin(p), 0, -0.014 + 0.003 * sin(2 * p)), root_rot=(0, 2.0 * sin(p), 3),
        spine=(3, -2.5 * sin(p), -2), neck=(0, 0, 0), head=(-4 + 1.2 * sin(2 * p), 2 * sin(p + 0.6), 5 * sin(p)),
        arm_L=dict(fwd=6 + 3 * sin(p + 0.5), out=10 + 2 * sin(p), elbow=16 + 4 * sin(p + 0.5)),
        arm_R=HIP_R, hair=(4 * sin(p - 1.0), -6 * sin(p - 0.8)), blink=1.0 if i == 5 else 0.0, mouth='smile'))

def breathing(i, n):
    p = PI2 * i / n
    b = sin(p)
    return B.resolve(P(
        root_loc=(0, 0, -0.014 + 0.005 * b), spine=(3 - 2.5 * b, 0, -2), neck=(-1.5 * b, 0, 0), head=(-4 - 1.5 * b, 0, 0),
        arm_L=dict(fwd=6 - 1.5 * b, out=10 + 2.5 * b, elbow=16 - 2 * b),
        arm_R={**HIP_R, 'out': HIP_R['out'] + 2 * b}, hair=(2.5 * sin(p - 1.2), 0), mouth='smile'))

IDLE0 = lambda: idle(0, 8)

def _idle_pose():
    return P(root_loc=(0, 0, -0.014), root_rot=(0, 0, 3), spine=(3, 0, -2), head=(-4, 0, 0),
             arm_L=dict(fwd=6, out=10, elbow=16), arm_R=HIP_R, mouth='smile')

def _crouch(depth=1.0):
    return P(root_loc=(0, 0.03 * depth, -0.20 * depth), root_rot=(14 * depth, 0, 0), spine=(24 * depth, 0, 0),
             head=(-16 * depth, 0, 0),
             arm_L=dict(fwd=-50 * depth, out=12, elbow=25), arm_R=dict(fwd=-55 * depth, out=14, twist=0, elbow=25, wrist=0),
             leg_L=ik(0.125, 0.00), leg_R=ik(-0.12, 0.04, twist=10), mouth='set', brow=-0.5, hair=(-8, 0))

def prepare_jump(i, n):
    t = i / (n - 1)
    mid = P(root_loc=(0, 0.01, -0.10), root_rot=(8, 0, 0), spine=(13, 0, 0), head=(-8, 0, 0),
            arm_L=dict(fwd=-12, out=14, elbow=25), arm_R=dict(fwd=-12, out=18, twist=20, elbow=40, wrist=0),
            leg_L=ik(0.12, 0.0), leg_R=ik(-0.115, 0.04, twist=10), mouth='set', brow=-0.3, hair=(-3, 0))
    return keyed([(0, _idle_pose()), (0.45, mid), (1.0, _crouch())], t)

def _air(i=0, n=8):
    p = PI2 * i / n
    return P(root_loc=(0, 0, 0.18 + 0.012 * sin(p)), root_rot=(12, 0, 0), spine=(10, 0, -6), head=(-14, 0, 0),
             leg_R=fk(fwd=62 + 6 * sin(p), out=6, knee=78 + 8 * sin(p + 1), ankle=-10),
             leg_L=fk(fwd=-26 + 6 * sin(p + math.pi), out=6, knee=72 + 8 * sin(p + math.pi + 1), ankle=-28),
             arm_L=dict(fwd=92 + 6 * sin(p), out=16, elbow=28, twist=0, wrist=0),
             arm_R=dict(fwd=-38 + 6 * sin(p + math.pi), out=24, twist=0, elbow=48, wrist=0),
             hair=(32 + 5 * sin(p + 1.5), 4 * sin(p)), mouth='grin', brow=0.2)

def jump_takeoff(i, n):
    t = i / (n - 1)
    k1 = P(root_loc=(0, 0.0, -0.11), root_rot=(18, 0, 0), spine=(18, 0, 0), head=(-14, 0, 0),
           arm_L=dict(fwd=15, out=14, elbow=30), arm_R=dict(fwd=5, out=16, twist=0, elbow=30, wrist=0),
           leg_L=ik(0.12, 0.0, toe=-10), leg_R=ik(-0.115, 0.04, toe=-15, twist=10), mouth='set', brow=-0.4, hair=(-6, 0))
    k2 = P(root_loc=(0, -0.03, 0.06), root_rot=(14, 0, 0), spine=(12, 0, -3), head=(-14, 0, 0),
           arm_L=dict(fwd=85, out=14, elbow=25), arm_R=dict(fwd=-10, out=18, twist=0, elbow=40, wrist=0),
           leg_L=ik(0.11, 0.10, 0.13, toe=-50), leg_R=fk(fwd=45, out=6, knee=70, ankle=-5),
           mouth='set', brow=-0.2, hair=(12, 0))
    return keyed([(0, _crouch()), (0.3, k1), (0.62, k2), (1.0, _air(0))], t)

def airborne(i, n):
    return B.resolve(_air(i, n))

def landing(i, n):
    t = i / (n - 1)
    k0 = P(root_loc=(0, 0, 0.10), root_rot=(6, 0, 0), spine=(6, 0, 0), head=(-12, 0, 0),
           leg_R=fk(fwd=28, out=6, knee=22, ankle=5), leg_L=fk(fwd=6, out=6, knee=30, ankle=-5),
           arm_L=dict(fwd=60, out=45, elbow=20), arm_R=dict(fwd=30, out=50, twist=0, elbow=20, wrist=0),
           hair=(28, 0), mouth='set')
    k1 = P(root_loc=(0, 0.0, -0.03), root_rot=(6, 0, 0), spine=(8, 0, 0), head=(-12, 0, 0),
           leg_L=ik(0.12, 0.05), leg_R=ik(-0.12, -0.06, twist=10),
           arm_L=dict(fwd=50, out=50, elbow=20), arm_R=dict(fwd=35, out=50, twist=0, elbow=20, wrist=0), hair=(22, 0), mouth='set')
    k2 = P(root_loc=(0, 0.02, -0.22), root_rot=(16, 0, 0), spine=(26, 0, 0), head=(-20, 0, 0),
           leg_L=ik(0.13, 0.05), leg_R=ik(-0.125, -0.06, twist=10),
           arm_L=dict(fwd=55, out=35, elbow=35), arm_R=dict(fwd=45, out=38, twist=0, elbow=35, wrist=0), hair=(-15, 0), mouth='set', brow=-0.3)
    k3 = P(root_loc=(0, 0.01, -0.10), root_rot=(8, 0, 0), spine=(12, 0, 0), head=(-10, 0, 0),
           leg_L=ik(0.125, 0.04), leg_R=ik(-0.12, -0.05, twist=10),
           arm_L=dict(fwd=25, out=25, elbow=25), arm_R=dict(fwd=22, out=25, twist=0, elbow=25, wrist=0), hair=(5, 0), mouth='smile')
    return keyed([(0, k0), (0.2, k1), (0.55, k2), (1.0, k3)], t)

def success(i, n):
    t = i / (n - 1)
    k0 = P(root_loc=(0, 0.01, -0.10), root_rot=(8, 0, 0), spine=(12, 0, 0), head=(-10, 0, 0),
           leg_L=ik(0.125, 0.04), leg_R=ik(-0.12, -0.05, twist=10),
           arm_L=dict(fwd=25, out=25, elbow=25), arm_R=dict(fwd=22, out=25, twist=0, elbow=25, wrist=0), hair=(5, 0), mouth='smile')
    k1 = P(root_loc=(0, 0, -0.04), root_rot=(2, 0, 0), spine=(2, 0, 0), head=(-6, 0, 0),
           leg_L=ik(0.12, 0.03), leg_R=ik(-0.12, -0.03, twist=10),
           arm_R=dict(fwd=40, out=85, twist=0, elbow=110, wrist=0), arm_L=dict(fwd=10, out=15, elbow=30),
           hair=(-6, 0), mouth='grin', brow=0.3)
    k2 = P(root_loc=(0, 0, -0.01), root_rot=(-2, 0, 0), spine=(-5, 0, 0), head=(-10, 0, 0),
           leg_L=ik(0.12, 0.03), leg_R=ik(-0.12, -0.03, twist=10),
           arm_R=dict(fwd=128, out=38, twist=0, elbow=18, wrist=0), arm_L=dict(fwd=22, out=22, elbow=95),
           hair=(10, 0), mouth='grin', brow=0.6)
    k3 = P(root_loc=(0, 0, -0.02), root_rot=(-1, 0, 0), spine=(-3, 0, 0), head=(-8, 0, 0),
           leg_L=ik(0.12, 0.03), leg_R=ik(-0.12, -0.03, twist=10),
           arm_R=dict(fwd=120, out=38, twist=0, elbow=26, wrist=0), arm_L=dict(fwd=18, out=20, elbow=85),
           hair=(2, 0), mouth='grin', brow=0.4)
    return keyed([(0, k0), (0.3, k1), (0.6, k2), (1.0, k3)], t)

def falling(i, n):
    p = PI2 * i / n
    return B.resolve(P(
        root_loc=(0, 0, 0.30), root_rot=(-28 + 4 * sin(p), 6 * sin(p), 0), spine=(-10, 0, 0),
        arm_L=dict(fwd=140 + 35 * sin(p), out=55, elbow=30), arm_R=dict(fwd=140 + 35 * sin(p + math.pi), out=60, twist=0, elbow=30, wrist=0),
        leg_L=fk(fwd=35 + 22 * sin(p + 0.5), out=10, knee=60 + 20 * sin(p + 2), ankle=10),
        leg_R=fk(fwd=20 + 22 * sin(p + math.pi + 0.5), out=10, knee=50 + 20 * sin(p + math.pi + 2), ankle=10),
        head=(-18, 0, 4 * sin(p)), mouth='o', brow=1.0, hair=(150 + 10 * sin(p), 8 * sin(p))))

def cashout_celebration(i, n):
    t = i / (n - 1)
    k1 = P(root_loc=(0, 0, -0.09), root_rot=(6, 0, 0), spine=(8, 0, 0), head=(-6, 0, 0),
           arm_L=dict(fwd=15, out=6, elbow=75), arm_R=dict(fwd=15, out=6, twist=0, elbow=75, wrist=0), mouth='grin', brow=0.3, hair=(-4, 0))
    k2 = P(root_loc=(0, 0, 0.10), root_rot=(-3, 0, 0), spine=(-6, 0, 0), head=(-14, 0, 0),
           leg_L=ik(0.11, 0.03, 0.15, toe=-30), leg_R=ik(-0.105, 0.05, 0.15, toe=-30, twist=10),
           arm_L=dict(fwd=10, out=125, elbow=15), arm_R=dict(fwd=130, out=36, twist=0, elbow=15, wrist=0), mouth='grin', brow=0.8, hair=(-18, 0))
    k3 = P(root_loc=(0, 0, -0.06), root_rot=(3, 0, 0), spine=(2, 0, 0), head=(-10, 0, 0),
           arm_L=dict(fwd=15, out=118, elbow=30), arm_R=dict(fwd=122, out=38, twist=0, elbow=30, wrist=0), mouth='grin', brow=0.6, hair=(12, 0))
    k4 = P(root_loc=(0, 0, -0.01), spine=(-4, 0, 0), head=(-12, 0, 0),
           arm_L=dict(fwd=6, out=132, elbow=40), arm_R=dict(fwd=136, out=34, twist=0, elbow=40, wrist=0), mouth='grin', brow=0.7, hair=(4, 0))
    k5 = P(root_loc=(0, 0, -0.02), spine=(-2, 0, 0), head=(-10, 0, 0),
           arm_L=dict(fwd=15, out=112, elbow=58), arm_R=dict(fwd=118, out=38, twist=0, elbow=58, wrist=0), mouth='grin', brow=0.6, hair=(-3, 0))
    k6 = P(root_loc=(0, 0, -0.014), spine=(2, 0, 0), head=(-6, 0, 0),
           arm_L=dict(fwd=30, out=18, elbow=40), arm_R=dict(fwd=20, out=30, twist=40, elbow=70, wrist=0), mouth='smile', brow=0.2, hair=(2, 0))
    return keyed([(0, _idle_pose()), (0.15, k1), (0.35, k2), (0.5, k3), (0.68, k4), (0.84, k5), (1.0, k6)], t)

def victory_celebration(i, n):
    p = PI2 * i / n
    return B.resolve(P(
        root_loc=(0, 0, -0.03 + 0.02 * cos(2 * p)), spine=(-5, 3 * sin(p), 4), head=(-16, 3 * sin(p), -6),
        arm_R=dict(fwd=132 + 5 * sin(2 * p), out=36, twist=0, elbow=14, wrist=0),
        arm_L=HIP_L, mouth='grin', brow=0.4, hair=(8 * sin(p + 1), 10 * sin(p)),
        glow=3.0 + 2.0 * sin(2 * p), compass_hand=True))

ANIMS = [
    # name, fn, frames, frame ms, loop
    ('idle', idle, 8, 125, True),
    ('breathing', breathing, 6, 160, True),
    ('prepare_jump', prepare_jump, 6, 70, False),
    ('jump_takeoff', jump_takeoff, 6, 55, False),
    ('airborne', airborne, 8, 75, True),
    ('landing', landing, 6, 60, False),
    ('success', success, 6, 100, False),
    ('falling', falling, 8, 85, True),
    ('cashout_celebration', cashout_celebration, 10, 100, False),
    ('victory_celebration', victory_celebration, 12, 100, True),
]

def ref_pose():
    return B.resolve(P(root_loc=(0, 0, -0.012), spine=(2, 0, 0), head=(-3, 0, 0),
                       arm_L=dict(fwd=4, out=16, elbow=12), arm_R=dict(fwd=4, out=16, twist=0, elbow=12, wrist=0),
                       leg_L=ik(0.11, 0.0, twist=6), leg_R=ik(-0.11, 0.0, twist=6), mouth='smile'))

REFS = [
    ('01_front', 0, ref_pose), ('02_three_quarter', 40, ref_pose), ('03_side', 90, ref_pose), ('04_back', 180, ref_pose),
    ('05_jumping', YAW, lambda: airborne(1, 8)), ('06_landing', YAW, lambda: landing(3, 6)),
    ('07_falling', YAW, lambda: falling(2, 8)), ('08_victory', YAW, lambda: victory_celebration(3, 12)),
]

# ----------------------------------------------------------------------------- driver
def main():
    a = sys.argv
    out = a[a.index('--out') + 1]
    only = a[a.index('--only') + 1].split(',') if '--only' in a else None
    spp = int(a[a.index('--samples') + 1]) if '--samples' in a else 48
    frame = int(a[a.index('--frame') + 1]) if '--frame' in a else FRAME
    B.build()
    B.SC.cycles.samples = spp
    os.makedirs(out, exist_ok=True)
    if '--refs' in a:
        os.makedirs(os.path.join(out, 'references'), exist_ok=True)
        for name, yaw, fn in REFS:
            if only and name not in only: continue
            B.set_camera(ORTHO, frame * 2, yaw=yaw, center_z=CENTER_Z)
            B.apply(fn())
            B.render(os.path.join(out, 'references', name + '.png'))
        return
    B.set_camera(ORTHO, frame, yaw=YAW, center_z=CENTER_Z)
    ax, ay = B.anchor()
    meta = {'anchor': [ax, ay]}
    for name, fn, n, ms, loop in ANIMS:
        if only and name not in only: continue
        d = os.path.join(out, 'frames', name); os.makedirs(d, exist_ok=True)
        for i in range(n):
            B.apply(fn(i, n))
            B.render(os.path.join(d, '%02d.png' % i))
    json.dump(meta, open(os.path.join(out, 'render_meta.json'), 'w'))

if __name__ == '__main__':
    main()
