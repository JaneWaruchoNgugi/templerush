"""Temple Rush explorer: procedural 3D model, poses, and renders (Blender 5.x / bpy).

Usage:  python build_explorer.py <out_dir> [--refs] [--sprites name,name] [--samples N] [--test]
One model, one camera, one light rig: every reference and sprite frame comes from the same scene,
so the character's identity, proportions, lighting and scale cannot drift between states.
"""
import bpy, addon_utils, math, sys, os, json
from mathutils import Vector, Matrix, Euler
from bpy_extras.object_utils import world_to_camera_view

R = math.radians
D = bpy.data

# ----------------------------------------------------------------------------- palette
def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

PAL = dict(
    skin='#9B6142', skin_dark='#7E4A31', lips='#6E3428',
    hair='#140D0A', hair_hi='#2A1A12', tie='#E8A33A',
    jacket='#D2601A', jacket_dark='#A8460F', top='#EFE6D2',
    pants='#4A3122', pants_dark='#3A261A', leather='#6B4226', leather_dark='#4B2D1A',
    glove='#3A2418', boot='#7A4E2C', boot_dark='#523219', sole='#2B1D15',
    gold='#D9A441', eye_white='#F4EEE6', iris='#3A2112', pupil='#0E0806',
    compass_glow='#38E8C9', bedroll='#7D7A4A',
)

def mat(name, hexc, rough=0.55, metal=0.0, sss=0.0, emit=None, emit_strength=0.0, coat=0.0, sheen=0.0):
    m = D.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (1.0, 0.35, 0.2)
        b.inputs['Subsurface Scale'].default_value = 0.01
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    return m

# ----------------------------------------------------------------------------- scene helpers
SC = None
J = {}        # joint name -> object
JW = {}       # joint name -> rest world position (character space, facing -Y)
OBJ = {}      # named render objects for toggling

def link(o):
    SC.collection.objects.link(o); return o

def joint(name, pos, parent=None):
    o = link(D.objects.new(name, None))
    o.empty_display_size = 0.03
    o.rotation_mode = 'ZXY'           # twist about bone, then forward, then sideways
    if parent:
        o.parent = J[parent]
        o.location = Vector(pos) - Vector(JW[parent])
    else:
        o.location = Vector(pos)
    J[name] = o; JW[name] = tuple(pos)
    return o

def _attach(o, parent, world_pos=None):
    if parent:
        o.parent = J[parent]
        if world_pos is not None:
            o.location = Vector(world_pos) - Vector(JW[parent])
    return o

def skin_chain(name, pts, radii, material, parent, levels=2):
    me = D.meshes.new(name)
    base = Vector(JW[parent])
    me.from_pydata([Vector(p) - base for p in pts], [(i, i + 1) for i in range(len(pts) - 1)], [])
    o = link(D.objects.new(name, me)); o.parent = J[parent]
    sk = o.modifiers.new('skin', 'SKIN'); sk.use_smooth_shade = True
    for i, r in enumerate(radii):
        me.skin_vertices[0].data[i].radius = r if isinstance(r, tuple) else (r, r)
    me.skin_vertices[0].data[0].use_root = True
    ss = o.modifiers.new('sub', 'SUBSURF'); ss.levels = levels; ss.render_levels = levels
    me.materials.append(material)
    return o

def ellipsoid(name, center, scale, material, parent, rot=(0, 0, 0), seg=32):
    me = D.meshes.new(name)
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(D.objects.new(name, me))
    o.scale = scale; o.rotation_euler = Euler([R(a) for a in rot], 'XYZ')
    _attach(o, parent, center)
    me.materials.append(material)
    return o

def rbox(name, center, dims, material, parent, rot=(0, 0, 0), bevel=0.3):
    import bmesh
    me = D.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
    o = link(D.objects.new(name, me)); o.scale = dims
    o.rotation_euler = Euler([R(a) for a in rot], 'XYZ')
    bv = o.modifiers.new('bev', 'BEVEL'); bv.width = bevel * 0.5; bv.segments = 4; bv.affect = 'EDGES'
    bv.offset_type = 'PERCENT'; bv.width_pct = bevel * 100
    ss = o.modifiers.new('sub', 'SUBSURF'); ss.levels = 1; ss.render_levels = 2
    for p in me.polygons: p.use_smooth = True
    _attach(o, parent, center)
    me.materials.append(material)
    return o

def torus(name, center, major, minor, material, parent, rot=(0, 0, 0), scale=(1, 1, 1)):
    import bmesh
    me = D.meshes.new(name); bm = bmesh.new()
    n1, n2 = 48, 12
    verts = []
    for i in range(n1):
        a = 2 * math.pi * i / n1
        for j in range(n2):
            b = 2 * math.pi * j / n2
            r = major + minor * math.cos(b)
            verts.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
    for i in range(n1):
        for j in range(n2):
            a = verts[i * n2 + j]; b_ = verts[((i + 1) % n1) * n2 + j]
            c = verts[((i + 1) % n1) * n2 + (j + 1) % n2]; d = verts[i * n2 + (j + 1) % n2]
            bm.faces.new((a, b_, c, d))
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(D.objects.new(name, me)); o.scale = scale
    o.rotation_euler = Euler([R(a) for a in rot], 'XYZ')
    _attach(o, parent, center)
    me.materials.append(material)
    return o

def cyl(name, center, radius, depth, material, parent, rot=(0, 0, 0), verts=40):
    import bmesh
    me = D.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(me); bm.free()
    o = link(D.objects.new(name, me)); o.rotation_euler = Euler([R(a) for a in rot], 'XYZ')
    bv = o.modifiers.new('bev', 'BEVEL'); bv.width = min(radius, depth) * 0.25; bv.segments = 3
    for p in me.polygons: p.use_smooth = True
    _attach(o, parent, center)
    me.materials.append(material)
    return o

def curve_line(name, pts, bevel, material, parent):
    cu = D.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = bevel; cu.bevel_resolution = 3; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    base = Vector(JW[parent])
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = Vector(p) - base; bp.handle_left_type = bp.handle_right_type = 'AUTO'
    o = link(D.objects.new(name, cu)); o.parent = J[parent]
    cu.materials.append(material)
    return o

# ----------------------------------------------------------------------------- head geometry
HEAD_C = Vector((0, -0.004, 1.585)); HEAD_S = Vector((0.112, 0.118, 0.138))

def face_y(x, z, inset=0.0):
    """y of the front of the head ellipsoid at (x, z)."""
    u = 1 - (x / HEAD_S.x) ** 2 - ((z - HEAD_C.z) / HEAD_S.z) ** 2
    return HEAD_C.y - HEAD_S.y * math.sqrt(max(u, 0.0)) + inset


def sculpt_head(name, material, scale=1.0, offset=(0, 0, 0)):
    """Single smooth head mesh: rounded cranium, tapered jaw, soft chin. Built in character space."""
    import bmesh
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=40, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        if z < 0:
            t = (-z) ** 1.6
            x *= 1 - 0.30 * t
            y *= 1 - 0.16 * t
            y -= 0.05 * t * (1 if y < 0 else 0.2)   # chin and jaw sit slightly forward
            z *= 1 + 0.03 * t                        # longer lower face
        if y > 0:
            y *= 1.04                                # fuller back of the skull
        if y < 0 and z > 0.1:
            y *= 0.93                                # flatter forehead
        v.co = Vector((x * HEAD_S.x * scale, y * HEAD_S.y * scale, z * HEAD_S.z * scale)) + HEAD_C + Vector(offset)
    bvh = BVHTree.FromBMesh(bm)
    me = D.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = link(D.objects.new(name, me)); o.parent = J['head']; o.location = -Vector(JW['head'])
    me.materials.append(material)
    return o, bvh

# ----------------------------------------------------------------------------- build
def build():
    global SC
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable('cycles', default_set=True)
    SC = bpy.context.scene
    M = {}
    M['skin'] = mat('skin', PAL['skin'], rough=0.5, sss=0.25)
    M['skin_dark'] = mat('skin_dark', PAL['skin_dark'], rough=0.5, sss=0.2)
    M['lips'] = mat('lips', PAL['lips'], rough=0.4)
    M['hair'] = mat('hair', PAL['hair'], rough=0.45)
    M['hair_hi'] = mat('hair_hi', PAL['hair_hi'], rough=0.5)
    M['tie'] = mat('tie', PAL['tie'], rough=0.35, metal=0.3)
    M['jacket'] = mat('jacket', PAL['jacket'], rough=0.62, sheen=0.3)
    M['jacket_dark'] = mat('jacket_dark', PAL['jacket_dark'], rough=0.65)
    M['top'] = mat('top', PAL['top'], rough=0.7, sheen=0.2)
    M['pants'] = mat('pants', PAL['pants'], rough=0.75, sheen=0.2)
    M['pants_dark'] = mat('pants_dark', PAL['pants_dark'], rough=0.75)
    M['leather'] = mat('leather', PAL['leather'], rough=0.45, coat=0.2)
    M['leather_dark'] = mat('leather_dark', PAL['leather_dark'], rough=0.5)
    M['glove'] = mat('glove', PAL['glove'], rough=0.5, coat=0.15)
    M['boot'] = mat('boot', PAL['boot'], rough=0.5, coat=0.2)
    M['boot_dark'] = mat('boot_dark', PAL['boot_dark'], rough=0.55)
    M['sole'] = mat('sole', PAL['sole'], rough=0.8)
    M['gold'] = mat('gold', PAL['gold'], rough=0.28, metal=1.0)
    M['eye_white'] = mat('eye_white', PAL['eye_white'], rough=0.25)
    M['iris'] = mat('iris', PAL['iris'], rough=0.2, coat=0.6)
    M['pupil'] = mat('pupil', PAL['pupil'], rough=0.2)
    M['spec'] = mat('spec', '#FFFFFF', emit='#FFFFFF', emit_strength=3.0)
    M['glow'] = mat('glow', PAL['compass_glow'], rough=0.1, emit=PAL['compass_glow'], emit_strength=2.5)
    M['bedroll'] = mat('bedroll', PAL['bedroll'], rough=0.8, sheen=0.3)
    M['mouth_in'] = mat('mouth_in', '#3A1210', rough=0.6)
    M['teeth'] = mat('teeth', '#F6F1EA', rough=0.35)
    M['lash'] = mat('lash', '#120C0A', rough=0.5)
    globals()['MATS'] = M

    # ---------------- rig (character space: faces -Y, character's left = +X, ground z = 0)
    tt = link(D.objects.new('turntable', None)); J['turntable'] = tt; JW['turntable'] = (0, 0, 0)
    joint('root', (0, 0, 0.93), 'turntable')
    joint('spine', (0, 0, 1.02), 'root')
    joint('neck', (0, 0, 1.40), 'spine')
    joint('head', (0, 0, 1.47), 'neck')
    for s, sx in (('L', 1), ('R', -1)):
        joint('shoulder_' + s, (0.165 * sx, 0.0, 1.355), 'spine')
        joint('elbow_' + s, (0.180 * sx, 0.0, 1.105), 'shoulder_' + s)
        joint('wrist_' + s, (0.186 * sx, 0.0, 0.865), 'elbow_' + s)
        joint('hip_' + s, (0.088 * sx, 0.0, 0.885), 'root')
        joint('knee_' + s, (0.090 * sx, 0.0, 0.485), 'hip_' + s)
        joint('ankle_' + s, (0.092 * sx, 0.0, 0.088), 'knee_' + s)
    joint('braid1', (0, 0.118, 1.70), 'head')
    joint('braid2', (0, 0.175, 1.63), 'braid1')
    joint('braid3', (0, 0.200, 1.50), 'braid2')
    joint('braid4', (0, 0.205, 1.37), 'braid3')

    # ---------------- torso
    skin_chain('hips', [(0, 0.005, 0.82), (0, 0.0, 0.90), (0, 0, 1.0), (0, 0, 1.08)],
               [(0.150, 0.112), (0.170, 0.120), (0.150, 0.106), (0.120, 0.090)], M['pants'], 'root')
    # cream top (visible through open jacket front)
    skin_chain('top', [(0, -0.004, 1.0), (0, -0.006, 1.14), (0, -0.01, 1.26), (0, -0.0, 1.36)],
               [(0.128, 0.094), (0.124, 0.090), (0.140, 0.104), (0.120, 0.082)], M['top'], 'spine')
    # jacket body: two halves offset sideways so the front reads as open
    for s, sx in (('L', 1), ('R', -1)):
        skin_chain('jacket_' + s,
                   [(0.036 * sx, 0.012, 1.03), (0.040 * sx, 0.010, 1.14), (0.048 * sx, 0.008, 1.26), (0.062 * sx, 0.006, 1.35)],
                   [(0.100, 0.100), (0.092, 0.094), (0.104, 0.104), (0.098, 0.084)], M['jacket'], 'spine')
        # lapel / collar
        ellipsoid('lapel_' + s, (0.062 * sx, -0.088, 1.31), (0.036, 0.018, 0.085), M['jacket_dark'], 'spine',
                  rot=(8, 0, -24 * sx))
        ellipsoid('collar_' + s, (0.058 * sx, -0.010, 1.392), (0.040, 0.034, 0.024), M['jacket_dark'], 'spine',
                  rot=(0, 30 * sx, -30 * sx))
        # chest pocket
        rbox('jpocket_' + s, (0.095 * sx, -0.094, 1.215), (0.055, 0.016, 0.05), M['jacket_dark'], 'spine',
             rot=(4, 0, 14 * sx), bevel=0.35)
    # hem band of the jacket
    torus('jacket_hem', (0, 0.008, 1.035), 0.112, 0.013, M['jacket_dark'], 'spine', scale=(1.05, 0.86, 1))
    # belt
    torus('belt', (0, 0.0, 0.975), 0.150, 0.020, M['leather'], 'root', scale=(1.07, 0.78, 1.0))
    rbox('buckle', (0, -0.122, 0.975), (0.048, 0.014, 0.036), M['gold'], 'root', bevel=0.4)
    rbox('buckle_in', (0, -0.131, 0.975), (0.028, 0.008, 0.018), M['leather_dark'], 'root', bevel=0.4)
    rbox('pouch_L', (0.152, -0.050, 0.945), (0.050, 0.040, 0.060), M['leather'], 'root', rot=(0, 0, -35))
    rbox('pouch_back', (0.10, 0.112, 0.95), (0.060, 0.035, 0.055), M['leather_dark'], 'root', rot=(0, 0, 20))
    # compass on the right hip (the side that faces the game camera)
    def compass(prefix, parent, center, rot, k=1.0):
        c = Vector(center)
        rm = Euler([R(a) for a in rot], 'XYZ').to_matrix()
        fwd = rm @ Vector((0, 0, 1)); up = rm @ Vector((0, 1, 0))
        o1 = cyl(prefix + '_case', c, 0.040 * k, 0.016 * k, M['gold'], parent, rot=rot)
        o2 = cyl(prefix + '_face', c, 0.031 * k, 0.018 * k, M['glow'], parent, rot=rot)
        o3 = torus(prefix + '_rim', c + fwd * 0.009 * k, 0.034 * k, 0.004 * k, M['gold'], parent, rot=rot)
        o4 = rbox(prefix + '_needle', c + fwd * 0.010 * k, (0.006 * k, 0.050 * k, 0.003 * k), M['gold'], parent, rot=rot, bevel=0.5)
        o5 = torus(prefix + '_loop', c + up * 0.046 * k, 0.011 * k, 0.0035 * k, M['gold'], parent, rot=(rot[0], rot[1] + 90, rot[2]))
        return [o1, o2, o3, o4, o5]
    OBJ['compass_belt'] = compass('compass', 'root', (-0.118, -0.108, 0.905), (90 + 8, 0, -38))
    rbox('compass_strap', (-0.112, -0.102, 0.958), (0.018, 0.010, 0.040), M['leather_dark'], 'root', rot=(0, 0, -38))
    OBJ['compass_hand'] = compass('hcompass', 'wrist_R', (-0.186, 0.0, 0.69), (-90, 0, 0), k=1.7)

    # backpack + bedroll + straps
    rbox('pack', (0, 0.175, 1.19), (0.26, 0.12, 0.30), M['leather'], 'spine', bevel=0.35)
    rbox('pack_flap', (0, 0.17, 1.30), (0.27, 0.135, 0.09), M['leather_dark'], 'spine', bevel=0.4)
    rbox('pack_pocket', (0, 0.238, 1.14), (0.17, 0.03, 0.12), M['leather_dark'], 'spine', bevel=0.4)
    rbox('pack_buckle', (0, 0.252, 1.18), (0.03, 0.01, 0.03), M['gold'], 'spine', bevel=0.4)
    cyl('bedroll', (0, 0.17, 1.385), 0.048, 0.30, M['bedroll'], 'spine', rot=(0, 90, 0))
    for s, sx in (('L', 1), ('R', -1)):
        torus('bedroll_tie_' + s, (0.10 * sx, 0.17, 1.385), 0.050, 0.006, M['leather_dark'], 'spine', rot=(0, 90, 0))
        curve_line('strap_' + s, [(0.085 * sx, 0.115, 1.30), (0.110 * sx, 0.06, 1.41), (0.115 * sx, -0.045, 1.395),
                                  (0.098 * sx, -0.104, 1.30), (0.092 * sx, -0.105, 1.10)], 0.011, M['leather_dark'], 'spine')

    # ---------------- arms
    for s, sx in (('L', 1), ('R', -1)):
        ellipsoid('shoulder_cap_' + s, (0.160 * sx, 0.0, 1.350), (0.056, 0.056, 0.056), M['jacket'], 'shoulder_' + s)
        skin_chain('upperarm_' + s, [(0.172 * sx, 0, 1.36), (0.178 * sx, 0, 1.23), (0.180 * sx, 0, 1.11)],
                   [0.056, 0.050, 0.046], M['jacket'], 'shoulder_' + s)
        skin_chain('forearm_sleeve_' + s, [(0.180 * sx, 0, 1.12), (0.183 * sx, 0, 1.02)],
                   [0.049, 0.046], M['jacket'], 'elbow_' + s)
        ellipsoid('elbow_ball_' + s, (0.180 * sx, 0.0, 1.108), (0.042, 0.042, 0.044), M['jacket'], 'elbow_' + s)
        torus('cuff_' + s, (0.183 * sx, 0, 1.012), 0.036, 0.011, M['jacket_dark'], 'elbow_' + s)
        skin_chain('forearm_' + s, [(0.183 * sx, 0, 1.0), (0.186 * sx, 0, 0.87)], [0.034, 0.029], M['skin'], 'elbow_' + s)
        # fingerless glove: palm + cuff in leather, fingers in skin
        torus('glove_cuff_' + s, (0.186 * sx, 0, 0.865), 0.024, 0.009, M['glove'], 'wrist_' + s)
        ellipsoid('palm_' + s, (0.186 * sx, -0.004, 0.810), (0.027, 0.050, 0.060), M['glove'], 'wrist_' + s)
        ellipsoid('knuckle_' + s, (0.188 * sx, -0.006, 0.762), (0.026, 0.049, 0.019), M['glove'], 'wrist_' + s)
        ellipsoid('fingers_' + s, (0.186 * sx, -0.008, 0.730), (0.023, 0.045, 0.042), M['skin'], 'wrist_' + s,
                  rot=(-10, 0, 0))
        ellipsoid('thumb_' + s, (0.172 * sx, -0.046, 0.795), (0.015, 0.016, 0.034), M['skin'], 'wrist_' + s,
                  rot=(25, -15 * sx, 0))

    # ---------------- legs
    for s, sx in (('L', 1), ('R', -1)):
        skin_chain('thigh_' + s, [(0.088 * sx, 0, 0.93), (0.090 * sx, 0.0, 0.72), (0.090 * sx, 0, 0.49)],
                   [(0.090, 0.092), (0.076, 0.078), (0.058, 0.060)], M['pants'], 'hip_' + s)
        rbox('cargo_' + s, (0.152 * sx, -0.005, 0.66), (0.030, 0.085, 0.11), M['pants_dark'], 'hip_' + s,
             rot=(0, -3 * sx, 0), bevel=0.4)
        rbox('cargo_flap_' + s, (0.158 * sx, -0.005, 0.715), (0.024, 0.090, 0.030), M['pants'], 'hip_' + s,
             rot=(0, -3 * sx, 0), bevel=0.4)
        ellipsoid('knee_pad_' + s, (0.090 * sx, -0.002, 0.485), (0.050, 0.050, 0.060), M['pants'], 'knee_' + s)
        skin_chain('shin_' + s, [(0.090 * sx, 0, 0.50), (0.091 * sx, 0.006, 0.40), (0.091 * sx, 0, 0.28)], [0.060, 0.062, 0.052], M['pants'], 'knee_' + s)
        # boots
        skin_chain('boot_shaft_' + s, [(0.092 * sx, 0.005, 0.30), (0.092 * sx, 0.005, 0.18), (0.092 * sx, 0.0, 0.07)],
                   [0.060, 0.056, 0.058], M['boot'], 'ankle_' + s)
        torus('boot_cuff_' + s, (0.092 * sx, 0.005, 0.295), 0.047, 0.012, M['boot_dark'], 'ankle_' + s)
        skin_chain('boot_foot_' + s, [(0.092 * sx, 0.03, 0.065), (0.092 * sx, -0.07, 0.058), (0.092 * sx, -0.155, 0.048)],
                   [(0.058, 0.052), (0.058, 0.050), (0.052, 0.042)], M['boot'], 'ankle_' + s)
        rbox('sole_' + s, (0.092 * sx, -0.052, 0.018), (0.094, 0.250, 0.034), M['sole'], 'ankle_' + s, bevel=0.3)
        torus('boot_strap_' + s, (0.092 * sx, 0.004, 0.15), 0.046, 0.007, M['boot_dark'], 'ankle_' + s)
        rbox('boot_buckle_' + s, (0.140 * sx, 0.004, 0.15), (0.010, 0.020, 0.018), M['gold'], 'ankle_' + s, bevel=0.4)
        for k, zz in enumerate((0.115, 0.085)):
            ellipsoid('lace_%s%d' % (s, k), (0.092 * sx, -0.080 + k * 0.03, zz), (0.030, 0.008, 0.006),
                      M['boot_dark'], 'ankle_' + s, rot=(35, 0, 0))

    # ---------------- head and face
    skin_chain('neck_mesh', [(0, 0.008, 1.36), (0, -0.002, 1.50)], [0.044, 0.040], M['skin'], 'neck')
    head_obj, bvh = sculpt_head('skull', M['skin'])
    globals()['HEAD_BVH'] = bvh
    def fy(x, z, out=0.0):
        """y of the front face surface at (x, z), pushed out by `out` (negative = inside)."""
        hit = bvh.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))
        return (hit[0].y if hit[0] is not None else HEAD_C.y) - out
    def on_face(x, z, out=0.0):
        return (x, fy(x, z, out), z)
    for s, sx in (('L', 1), ('R', -1)):
        ellipsoid('ear_' + s, (0.106 * sx, 0.012, 1.568), (0.015, 0.025, 0.032), M['skin'], 'head')
        torus('earring_' + s, (0.112 * sx, 0.008, 1.522), 0.017, 0.0035, M['gold'], 'head', rot=(0, 90, 0))
        ex, ez = 0.043 * sx, 1.578
        ey = fy(ex, ez, -0.006)
        yaw = -20 * sx
        OBJ['eye_' + s] = ellipsoid('eyewhite_' + s, (ex, ey, ez), (0.022, 0.011, 0.026), M['eye_white'], 'head', rot=(0, 0, yaw))
        ix = ex - 0.003 * sx
        OBJ['iris_' + s] = ellipsoid('iris_' + s, (ix, ey - 0.0075, ez - 0.002), (0.0150, 0.006, 0.0172), M['iris'], 'head', rot=(0, 0, yaw))
        OBJ['pupil_' + s] = ellipsoid('pupil_' + s, (ix, ey - 0.0112, ez - 0.002), (0.0072, 0.003, 0.0085), M['pupil'], 'head', rot=(0, 0, yaw))
        OBJ['spec_' + s] = ellipsoid('spec_' + s, (ix + 0.005, ey - 0.0135, ez + 0.006), (0.0040, 0.0015, 0.0040), M['spec'], 'head')
        # upper lash line hugging the top of the eye, with a small flick at the outer corner
        lash = [on_face(ex + dx * sx, ez + dz, 0.0035) for dx, dz in ((-0.021, 0.006), (-0.010, 0.0235), (0.004, 0.0262), (0.017, 0.019), (0.027, 0.020))]
        OBJ['lid_' + s] = [curve_line('lash_' + s, lash, 0.0028, M['lash'], 'head')]
        closed = [on_face(ex + dx * sx, ez + dz, 0.002) for dx, dz in ((-0.020, 0.0), (0.0, -0.007), (0.020, 0.0))]
        OBJ['closed_' + s] = [curve_line('closed_' + s, closed, 0.0028, M['lash'], 'head')]
        # skin lid covering the eye when blinking
        OBJ['lidcover_' + s] = ellipsoid('lidcover_' + s, (ex, ey + 0.001, ez), (0.024, 0.012, 0.028), M['skin'], 'head', rot=(0, 0, yaw))
        brow = [on_face(0.046 * sx + dx * sx, 1.618 + dz, 0.003) for dx, dz in ((-0.024, -0.002), (-0.004, 0.006), (0.018, 0.004), (0.028, -0.003))]
        OBJ['brow_' + s] = curve_line('brow_' + s, brow, 0.0042, M['hair'], 'head')
    ellipsoid('nose', on_face(0, 1.548, -0.005), (0.012, 0.011, 0.013), M['skin'], 'head')
    ellipsoid('nose_tip', on_face(0, 1.541, -0.004), (0.015, 0.009, 0.008), M['skin_dark'], 'head')
    # mouths
    mz = 1.509
    def smile_pts(w, curve, out=0.002):
        return [on_face(x, mz + curve * (x / w) ** 2, out) for x in (-w, -w / 2, 0, w / 2, w)]
    OBJ['mouth_smile'] = [curve_line('mouth_smile', smile_pts(0.026, 0.007), 0.0036, M['lips'], 'head'),
                          ellipsoid('lower_lip', on_face(0, mz - 0.008, -0.004), (0.014, 0.006, 0.005), M['lips'], 'head')]
    OBJ['mouth_grin'] = [
        ellipsoid('grin_in', on_face(0, mz - 0.006, -0.005), (0.026, 0.007, 0.015), M['mouth_in'], 'head'),
        ellipsoid('grin_teeth', on_face(0, mz + 0.004, -0.004), (0.022, 0.007, 0.0055), M['teeth'], 'head'),
        curve_line('grin_lip', smile_pts(0.028, 0.008, 0.002), 0.0028, M['lips'], 'head'),
    ]
    OBJ['mouth_o'] = [ellipsoid('o_in', on_face(0, mz - 0.006, -0.005), (0.012, 0.007, 0.016), M['mouth_in'], 'head')]
    OBJ['mouth_set'] = [curve_line('mouth_set', [on_face(x, mz + 0.003 * abs(x) / 0.022, 0.002) for x in (-0.022, 0, 0.022)], 0.0036, M['lips'], 'head')]

    # hair: snug cap pulled back to a high braided ponytail, with soft baby-hair edges
    cap = sculpt_head('hair_cap', M['hair'], scale=1.06, offset=(0, 0.030, 0.036))[0]
    ellipsoid('hair_crown', (0, 0.05, 1.70), (0.10, 0.10, 0.06), M['hair'], 'head')
    torus('hair_tie', (0, 0.112, 1.710), 0.036, 0.011, M['tie'], 'braid1', rot=(-50, 0, 0))
    ellipsoid('pony_base', (0, 0.135, 1.712), (0.050, 0.050, 0.046), M['hair'], 'braid1')
    # braid lobes between braid joints; alternating left/right weave
    segs = [('braid1', JW['braid1'], JW['braid2'], 0.046, 0.042), ('braid2', JW['braid2'], JW['braid3'], 0.042, 0.035),
            ('braid3', JW['braid3'], JW['braid4'], 0.035, 0.026)]
    k = 0
    for jn, a, b, ra, rb in segs:
        a, b = Vector(a), Vector(b)
        n = 4
        d = (b - a); ln = d.length; d.normalize()
        ang = math.degrees(math.atan2(d.y, -d.z))
        for i in range(n):
            t = (i + 0.5) / n
            p = a.lerp(b, t)
            r = ra + (rb - ra) * t
            side = 1 if k % 2 == 0 else -1
            p = p + Vector((0.010 * side, 0, 0))
            ellipsoid('braid_%02d' % k, tuple(p), (r * 0.80, r * 0.85, ln / n * 0.85), M['hair'] if k % 3 else M['hair_hi'],
                      jn, rot=(ang, side * 22, 0))
            k += 1
    torus('braid_tie', JW['braid4'], 0.020, 0.007, M['tie'], 'braid4', rot=(-80, 0, 0))
    for i, (dx, dz) in enumerate(((0, -0.035), (0.016, -0.022), (-0.016, -0.024))):
        ellipsoid('braid_tuft_%d' % i, (dx, JW['braid4'][1] + 0.005, JW['braid4'][2] + dz), (0.017, 0.017, 0.030),
                  M['hair'], 'braid4', rot=(0, dx * 900, 0))

    J['head'].scale = (1.12, 1.12, 1.12)   # stylised: slightly larger head for readability at sprite size
    # rest stance offsets for IK
    globals()['REST_ROOT'] = Vector(JW['root'])

    setup_render()


# ----------------------------------------------------------------------------- camera and lights
CAM_YAW = 52.0      # character turned toward screen-right, near profile like the game mockup
CAM_ELEV = 6.0

def setup_render():
    sc = SC
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.compression = 15
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    w = D.worlds.new('world'); sc.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (*lin('#6E6A66'), 1); bg.inputs['Strength'].default_value = 0.42

    cam = link(D.objects.new('cam', D.cameras.new('cam')))
    cam.data.type = 'ORTHO'
    sc.camera = cam
    def light(name, kind, energy, color, rot, size=None, loc=(0, 0, 0)):
        l = D.lights.new(name, kind); l.energy = energy; l.color = lin(color)
        if size is not None:
            if kind == 'SUN': l.angle = R(size)
            else: l.size = size
        o = link(D.objects.new(name, l)); o.rotation_euler = Euler([R(a) for a in rot], 'XYZ'); o.location = loc
        return o
    # key: warm sun from upper front-left of camera (matches the bright jungle daylight)
    light('key', 'SUN', 3.8, '#FFF1DC', (50, 0, -32), size=6)
    # fill: soft cool from camera right
    light('fill', 'SUN', 0.9, '#CFE3FF', (70, 0, 55), size=20)
    # rim: warm-gold kicker from behind for silhouette separation
    light('rim', 'SUN', 3.0, '#FFD9A0', (-60, 0, 160), size=8)
    light('rim2', 'SUN', 1.4, '#BFE6FF', (-50, 0, -150), size=8)

def set_camera(ortho, res, yaw=CAM_YAW, center_z=1.0, elev=CAM_ELEV):
    sc = SC
    sc.render.resolution_x = sc.render.resolution_y = res
    J['turntable'].rotation_euler = (0, 0, R(yaw))
    cam = sc.camera
    cam.data.ortho_scale = ortho
    d = 12.0
    cam.location = (0, -d * math.cos(R(elev)), center_z + d * math.sin(R(elev)))
    cam.rotation_euler = (R(90 - elev), 0, 0)
    cam.data.clip_end = 50

def anchor():
    bpy.context.view_layer.update()
    co = world_to_camera_view(SC, SC.camera, Vector((0, 0, 0)))
    return round(co.x, 4), round(1 - co.y, 4)

# ----------------------------------------------------------------------------- posing
L1 = JW_THIGH = None

def mrot(e):
    return Euler([R(a) for a in e], 'ZXY')

def solve_leg(side, target, root_loc, root_rot, toe=0.0, twist=0.0):
    """2-bone IK. target = ankle position in character space. Returns hip, knee, ankle eulers (deg)."""
    hip_off = Vector(JW['hip_' + side]) - Vector(JW['root'])
    l1 = (Vector(JW['hip_' + side]) - Vector(JW['knee_' + side])).length
    l2 = (Vector(JW['knee_' + side]) - Vector(JW['ankle_' + side])).length
    Mr = Matrix.Translation(Vector(JW['root']) + Vector(root_loc)) @ mrot(root_rot).to_matrix().to_4x4()
    v = Mr.inverted() @ Vector(target) - hip_off
    d = min(v.length, (l1 + l2) * 0.9995)
    phi = math.atan2(-v.x, -v.z)
    zp = -math.hypot(v.x, v.z)
    alpha = math.atan2(v.y, -zp)
    c_knee = (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)
    beta = math.pi - math.acos(max(-1, min(1, c_knee)))
    c_g = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
    gamma = math.acos(max(-1, min(1, c_g)))
    theta = alpha - gamma
    hip = (math.degrees(theta), math.degrees(phi), twist)
    knee = (math.degrees(beta), 0, 0)
    # keep the sole parallel to the ground
    ankle = (-(math.degrees(theta + beta) + root_rot[0]) - toe, -math.degrees(phi) - root_rot[1], 0)
    return hip, knee, ankle

def arm_euler(side, fwd=0, out=0, twist=0):
    sx = 1 if side == 'L' else -1
    return (-fwd, -out * sx, -twist * sx)

def leg_euler(side, fwd=0, out=0, twist=0):
    sx = 1 if side == 'L' else -1
    return (-fwd, -out * sx, twist * sx)

BASE = dict(
    root_loc=(0, 0, 0), root_rot=(0, 0, 0),
    spine=(3, 0, 0), neck=(0, 0, 0), head=(-3, 0, 0),
    arm_L=dict(fwd=4, out=11, twist=0, elbow=14, wrist=0),
    arm_R=dict(fwd=4, out=11, twist=0, elbow=14, wrist=0),
    leg_L=dict(ik=(0.105, -0.01, 0.088), toe=0, twist=6),
    leg_R=dict(ik=(-0.105, 0.01, 0.088), toe=0, twist=6),
    hair=(0, 0), mouth='smile', brow=0.0, blink=0.0, glow=2.5, compass_hand=False,
)

def resolve(p):
    """Return pose with legs converted to FK eulers."""
    q = dict(p)
    for s in ('L', 'R'):
        lg = p['leg_' + s]
        if 'ik' in lg:
            q['legfk_' + s] = solve_leg(s, lg['ik'], p['root_loc'], p['root_rot'], lg.get('toe', 0), lg.get('twist', 0) * (1 if s == 'L' else -1))
        else:
            q['legfk_' + s] = (leg_euler(s, lg.get('fwd', 0), lg.get('out', 0), lg.get('twist', 0)),
                               (lg.get('knee', 0), 0, 0), (-lg.get('ankle', 0), 0, 0))
    return q

def lerp(a, b, t):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a + (b - a) * t
    if isinstance(a, (tuple, list)):
        return tuple(lerp(x, y, t) for x, y in zip(a, b))
    if isinstance(a, dict):
        return {k: lerp(a[k], b.get(k, a[k]), t) for k in a}
    return a if t < 0.5 else b

def blend(pa, pb, t):
    """Interpolate two resolved poses."""
    out = {}
    for k in pa:
        if k.startswith('leg_'):
            continue
        out[k] = lerp(pa[k], pb.get(k, pa[k]), t)
    return out

def P(**kw):
    p = json.loads(json.dumps(BASE))
    for k, v in kw.items():
        if isinstance(v, dict) and isinstance(p.get(k), dict) and 'ik' not in v and 'fwd' not in v or (isinstance(v, dict) and k.startswith('arm')):
            p[k] = {**p[k], **v}
        else:
            p[k] = v
    for k in ('root_loc', 'root_rot', 'spine', 'neck', 'head', 'hair'):
        p[k] = tuple(p[k])
    for s in ('L', 'R'):
        if 'ik' in p['leg_' + s]:
            p['leg_' + s]['ik'] = tuple(p['leg_' + s]['ik'])
    return p

def apply(q):
    rl = Vector(JW['root']) + Vector(q['root_loc'])
    J['root'].location = rl
    J['root'].rotation_euler = mrot(q['root_rot'])
    J['spine'].rotation_euler = mrot(q['spine'])
    J['neck'].rotation_euler = mrot(q['neck'])
    J['head'].rotation_euler = mrot(q['head'])
    for s in ('L', 'R'):
        a = q['arm_' + s]
        J['shoulder_' + s].rotation_euler = mrot(arm_euler(s, a['fwd'], a['out'], a['twist']))
        J['elbow_' + s].rotation_euler = mrot((-a['elbow'], 0, 0))
        J['wrist_' + s].rotation_euler = mrot((-a['wrist'], 0, 0))
        hip, knee, ankle = q['legfk_' + s]
        J['hip_' + s].rotation_euler = mrot(hip)
        J['knee_' + s].rotation_euler = mrot(knee)
        J['ankle_' + s].rotation_euler = mrot(ankle)
    hb, hs = q['hair']
    J['braid1'].rotation_euler = mrot((hb * 0.45, hs * 0.4, 0))
    J['braid2'].rotation_euler = mrot((hb * 0.35, hs * 0.35, 0))
    J['braid3'].rotation_euler = mrot((hb * 0.3, hs * 0.3, 0))
    # face
    mouth = q['mouth']
    for name in ('mouth_smile', 'mouth_grin', 'mouth_o', 'mouth_set'):
        for o in OBJ[name]:
            o.hide_render = (name != 'mouth_' + mouth)
    blink = max(0.0, min(1.0, q['blink']))
    for s in ('L', 'R'):
        shut = blink > 0.5
        for part in ('eye_', 'iris_', 'pupil_', 'spec_'):
            OBJ[part + s].hide_render = shut
        for o in OBJ['lid_' + s]: o.hide_render = shut
        for o in OBJ['closed_' + s]: o.hide_render = not shut
        OBJ['lidcover_' + s].hide_render = not shut
        OBJ['brow_' + s].location.z = q['brow'] * 0.010
    for o in OBJ['compass_belt']:
        o.hide_render = q['compass_hand']
    for o in OBJ['compass_hand']:
        o.hide_render = not q['compass_hand']
    MATS['glow'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = q['glow']
    bpy.context.view_layer.update()

def render(path, samples=None):
    if samples: SC.cycles.samples = samples
    SC.render.filepath = path
    bpy.ops.render.render(write_still=True)

if __name__ == '__main__':
    build()
    out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else '/tmp/tr_out'
    os.makedirs(out, exist_ok=True)
    set_camera(float(os.environ.get("ORTHO", 2.0)), 512, yaw=float(os.environ.get('YAW', CAM_YAW)), center_z=0.95)
    apply(resolve(P()))
    render(os.path.join(out, 'test.png'), samples=int(os.environ.get('SPP', 24)))
