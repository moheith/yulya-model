"""Phase 3: Author AAA Modular Quad-Dominant Assets for Yulya (Unit 7) on top of 01_base_body.blend.
Produces immutable blender/02_modular_assets.blend and Gate 3 8-angle Jacket-ON/OFF + wireframe renders."""
import math
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

SCRIPTS_DIR = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\blender\scripts")
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from p3_geom_utils import (
    add_hair_ribbon,
    add_surface_strap,
    add_buckle,
    add_torus_ring,
    add_faceted_diamond,
    add_faceted_heart_crystal,
    add_chain_curve,
    add_box_oriented,
    project_to_body,
)

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
BASE_BLEND = ROOT / "blender" / "01_base_body.blend"
OUT_BLEND = ROOT / "blender" / "02_modular_assets.blend"
MAQ_DIR = ROOT / "colab_jobs" / "outputs"
TMP_G3 = ROOT / "qa_renders" / "_tmp_gate3"
TMP_G3.mkdir(parents=True, exist_ok=True)

# 1. Load immutable Phase 1 milestone
bpy.ops.wm.open_mainfile(filepath=str(BASE_BLEND))
arm = bpy.data.objects["Armature"]
body = bpy.data.objects["Base_Body"]
head = bpy.data.objects["Base_Head"]
iris = bpy.data.objects["Base_Eyes_Iris"]
cornea = bpy.data.objects["Base_Eyes_Cornea"]
brows = bpy.data.objects["Base_Eyebrows"]
mouth = bpy.data.objects["Base_MouthInterior"]

# Reset pose to T-Pose Rest
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.context.view_layer.update()

# 2. Lift character cleanly by +0.050 m (platform boot sole height) so booted crown == 1.700 m and treads == 0.000 m
Z_LIFT = 0.050
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for b in arm.data.edit_bones:
    b.head.z += Z_LIFT
    b.tail.z += Z_LIFT
bpy.ops.object.mode_set(mode="OBJECT")

for obj in (body, head, iris, cornea, brows, mouth):
    for v in obj.data.vertices:
        v.co.z += Z_LIFT
    if obj.data.shape_keys:
        for kb in obj.data.shape_keys.key_blocks:
            for d in kb.data:
                d.co.z += Z_LIFT
    obj.data.update()

bpy.context.view_layer.update()
print(f"Lifted base character +{Z_LIFT:.3f}m for platform boots. Crown Z = {max(v.co.z for v in body.data.vertices):.4f}m")

# Build BVHTree of intact Base_Body + Base_Head BEFORE any under-clothing polygon cleanup
def build_bvh(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    return bvh

bvh_body = build_bvh(body)
bvh_head = build_bvh(head)

# Helper: clean preview materials (strictly mapped to the 8 final material slots!)
def get_or_make_mat(name, color, rough=0.45, metal=0.0, alpha=1.0, emit=0.0):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    if emit > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return m

mat_hair       = get_or_make_mat("Mat_Hair", (0.72, 0.56, 0.90), rough=0.38)
mat_outfit     = get_or_make_mat("Mat_Outfit", (0.09, 0.08, 0.12), rough=0.32)
mat_gems_metal = get_or_make_mat("Mat_Gems_Metal", (0.68, 0.42, 0.92), rough=0.18, metal=0.75)

# Sub-color preview materials ONLY for Phase 3 clay readability (merged cleanly into the 8 final atlased materials in Phase 4!)
mat_p3_leather = get_or_make_mat("P3_BlackLeather", (0.07, 0.06, 0.09), rough=0.26)
mat_p3_purple  = get_or_make_mat("P3_PurpleTrim", (0.44, 0.20, 0.72), rough=0.34)
mat_p3_plaid   = get_or_make_mat("P3_PlaidSkirt", (0.16, 0.10, 0.25), rough=0.62)
mat_p3_jacket  = get_or_make_mat("P3_JacketShell", (0.11, 0.10, 0.14), rough=0.46)
mat_p3_lining  = get_or_make_mat("P3_PurpleLining", (0.46, 0.20, 0.76), rough=0.52)
mat_p3_silver  = get_or_make_mat("P3_SilverMetal", (0.82, 0.84, 0.90), rough=0.20, metal=0.92)
mat_p3_amethyst = get_or_make_mat("P3_AmethystGem", (0.58, 0.24, 0.96), rough=0.10, metal=0.15, emit=0.35)
mat_p3_tread   = get_or_make_mat("P3_DarkTread", (0.05, 0.04, 0.06), rough=0.72)

# Clean Collections
col_mod = bpy.data.collections.new("02_Modular_Assets")
bpy.context.scene.collection.children.link(col_mod)

col_guides = bpy.data.collections.new("Maquette_Guides")
bpy.context.scene.collection.children.link(col_guides)
col_guides.hide_render = True
col_guides.hide_viewport = True

# Import Colab Hunyuan3D-2mv maquettes strictly into non-rendering Maquette_Guides collection
for mname in ("maquette_jacket_on.glb", "maquette_jacket_off.glb"):
    mp = MAQ_DIR / mname
    if mp.exists():
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(mp))
        added = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in added if o.type == "MESH"]
        if meshes:
            bpy.context.view_layer.update()
            pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
            zs = [p.z for p in pts]; xs = [p.x for p in pts]; ys = [p.y for p in pts]
            sc = 1.70 / max(max(zs) - min(zs), 1e-4)
            cx = 0.5 * (min(xs) + max(xs)); cy = 0.5 * (min(ys) + max(ys)); z0 = min(zs)
            for o in added:
                for c in list(o.users_collection):
                    c.objects.unlink(o)
                col_guides.objects.link(o)
                o.name = f"Guide_{mname.replace('.glb','')}_{o.name}"
                o.hide_render = True
                o.hide_viewport = True
            for o in meshes:
                o.scale = (sc, sc, sc)
                o.location = (-cx * sc, -cy * sc, -z0 * sc)

def finalize_mesh_obj(name, bm, mats, parent_arm=arm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col_mod.objects.link(obj)
    for m in mats:
        obj.data.materials.append(m)
    obj.parent = parent_arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = parent_arm
    return obj

# ==============================================================================
# MODULE 1: HAIR_SYSTEM (Scalp Dome + Bangs + Side Locks + Back + Ahoge + Twin-Tails + Hair Cuffs)
# ==============================================================================
print("Authoring Module 1: Hair_System...")
bm_hair = bmesh.new()
uv_hair = bm_hair.loops.layers.uv.new("UVMap")
# Material slots: 0=Mat_Hair, 1=P3_BlackLeather (cuff rims), 2=P3_PurpleTrim (cuff center band)

# 1A. Inner Scalp Dome (snug over cranium so ZERO bald spots ever show!)
# Cranium center approx (0, 0.028, 1.590), rx=0.104, ry=0.114, rz=0.114
n_u, n_v = 24, 14
scalp_rings = []
for iv in range(n_v):
    # theta from top crown (0.04*pi) down to nape/temples (0.70*pi)
    t = iv / (n_v - 1)
    phi = 0.05 * math.pi + t * 0.65 * math.pi
    ring = []
    for iu in range(n_u):
        ang = 2 * math.pi * iu / n_u  # 0 = +X, pi/2 = +Y (back), -pi/2 = -Y (front)
        # Cut open the front face opening cleanly!
        # In front (-Y, sin(ang) < -0.25), keep scalp high above forehead (Z >= 1.595)
        sx = math.cos(ang) * math.sin(phi) * 0.105
        sy = 0.028 + math.sin(ang) * math.sin(phi) * 0.116
        sz = 1.592 + math.cos(phi) * 0.114
        # Lift front face rim above brow line cleanly
        front_fac = max(0.0, -math.sin(ang))
        if front_fac > 0.15 and sz < 1.592 + 0.042 * front_fac:
            sz = 1.592 + 0.042 * front_fac
            sy = max(sy, -0.088)
        # Taper back nape neatly down to Z=1.455
        back_fac = max(0.0, math.sin(ang))
        if back_fac > 0.25 and t > 0.7:
            sz -= 0.025 * back_fac * ((t - 0.7) / 0.3)
        ring.append(bm_hair.verts.new(Vector((sx, sy, sz))))
    scalp_rings.append(ring)

crown_v = bm_hair.verts.new(Vector((0.0, 0.028, 1.707)))
for iu in range(n_u):
    iun = (iu + 1) % n_u
    f = bm_hair.faces.new((crown_v, scalp_rings[0][iu], scalp_rings[0][iun]))
    f.material_index = 0; f.smooth = True
for iv in range(n_v - 1):
    for iu in range(n_u):
        iun = (iu + 1) % n_u
        f = bm_hair.faces.new((scalp_rings[iv][iu], scalp_rings[iv+1][iu], scalp_rings[iv+1][iun], scalp_rings[iv][iun]))
        f.material_index = 0; f.smooth = True
        va = iv / (n_v - 1); vb = (iv + 1) / (n_v - 1)
        ua = iu / n_u; ub = (iu + 1) / n_u
        for lp, uv in zip(f.loops, [(ua, va), (ua, vb), (ub, vb), (ub, va)]):
            lp[uv_hair].uv = uv

# Helper to generate smooth cubic-interpolated hair strand from control points
def catmull_sample(ctrl, samples=16):
    pts = [Vector(p) for p in ctrl]
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    segs = len(pts) - 1
    for i in range(samples):
        u = i / (samples - 1) * segs
        idx = min(segs - 1, int(u))
        t = u - idx
        p0, p1, p2, p3 = ext[idx], ext[idx+1], ext[idx+2], ext[idx+3]
        t2, t3 = t*t, t*t*t
        p = 0.5 * ((2*p1) + (-p0 + p2)*t + (2*p0 - 5*p1 + 4*p2 - p3)*t2 + (-p0 + 3*p1 - 3*p2 + p3)*t3)
        out.append(p)
    return out

def add_sculpted_strand(ctrl, w_root, w_mid, w_tip, th_scale=0.52, samples=14, roll_end=0.0):
    pts = catmull_sample(ctrl, samples)
    ws, ths, rolls = [], [], []
    for i in range(samples):
        t = i / (samples - 1)
        if t < 0.35:
            u = t / 0.35
            w = w_root * (1 - u) + w_mid * u
        else:
            u = (t - 0.35) / 0.65
            w = w_mid * (1 - u**1.4) + w_tip * (u**1.4)
        ws.append(w)
        ths.append(w * th_scale)
        rolls.append(roll_end * t)
    add_hair_ribbon(bm_hair, pts, ws, ths, rolls=rolls, mat_idx=0, uv_layer=uv_hair)

# 1B. Layered Wispy Bangs (13 strands framing brows & eyes cleanly — BOTH violet irises 100% unobstructed!)
bang_specs = [
    # Center longest wispy tip curving softly down between eyes (X=0, Z down to 1.538)
    ([(0.000, 0.015, 1.702), (0.000, -0.075, 1.664), (0.004, -0.104, 1.602), (0.006, -0.105, 1.564), (0.002, -0.100, 1.538)], 0.022, 0.028, 0.004),
    # Inner L/R bangs arching softly over inner brows (stopping ABOVE eyes at Z=1.556!)
    ([(-0.014, 0.014, 1.700), (-0.022, -0.074, 1.660), (-0.024, -0.102, 1.602), (-0.019, -0.102, 1.574), (-0.011, -0.098, 1.556)], 0.022, 0.028, 0.004),
    ([( 0.014, 0.014, 1.700), ( 0.022, -0.074, 1.660), ( 0.024, -0.102, 1.602), ( 0.019, -0.102, 1.574), ( 0.011, -0.098, 1.556)], 0.022, 0.028, 0.004),
    # Mid-eye feathered bangs curving gently outward so irises stay 100% open & lush!
    ([(-0.028, 0.012, 1.696), (-0.044, -0.068, 1.656), (-0.048, -0.096, 1.602), (-0.045, -0.096, 1.576), (-0.036, -0.092, 1.560)], 0.024, 0.030, 0.0045),
    ([( 0.028, 0.012, 1.696), ( 0.044, -0.068, 1.656), ( 0.048, -0.096, 1.602), ( 0.045, -0.096, 1.576), ( 0.036, -0.092, 1.560)], 0.024, 0.030, 0.0045),
    # Outer eye-framing layered bangs curving cleanly outside eye corners
    ([(-0.042, 0.010, 1.690), (-0.068, -0.056, 1.648), (-0.074, -0.084, 1.592), (-0.072, -0.086, 1.548), (-0.064, -0.082, 1.520)], 0.026, 0.032, 0.0045),
    ([( 0.042, 0.010, 1.690), ( 0.068, -0.056, 1.648), ( 0.074, -0.084, 1.592), ( 0.072, -0.086, 1.548), ( 0.064, -0.082, 1.520)], 0.026, 0.032, 0.0045),
    # Temple transition strands blending bangs into cheek side-locks
    ([(-0.056, 0.008, 1.682), (-0.088, -0.036, 1.630), (-0.094, -0.062, 1.565), (-0.088, -0.066, 1.510), (-0.076, -0.062, 1.468)], 0.028, 0.034, 0.005),
    ([( 0.056, 0.008, 1.682), ( 0.088, -0.036, 1.630), ( 0.094, -0.062, 1.565), ( 0.088, -0.066, 1.510), ( 0.076, -0.062, 1.468)], 0.028, 0.034, 0.005),
    # Soft feathered upper-layer accent bangs curving organically for HoYoverse depth
    ([(-0.008, 0.005, 1.703), (-0.015, -0.082, 1.662), (-0.016, -0.108, 1.604), (-0.010, -0.106, 1.570)], 0.016, 0.020, 0.003),
    ([( 0.008, 0.005, 1.703), ( 0.015, -0.082, 1.662), ( 0.016, -0.108, 1.604), ( 0.010, -0.106, 1.570)], 0.016, 0.020, 0.003),
    ([(-0.035, 0.006, 1.694), (-0.058, -0.068, 1.652), (-0.062, -0.095, 1.596), (-0.054, -0.093, 1.566)], 0.017, 0.021, 0.003),
    ([( 0.035, 0.006, 1.694), ( 0.058, -0.068, 1.652), ( 0.062, -0.095, 1.596), ( 0.054, -0.093, 1.566)], 0.017, 0.021, 0.003),
]
for ctrl, wr, wm, wt in bang_specs:
    add_sculpted_strand(ctrl, wr, wm, wt, th_scale=0.52, samples=14)

# 1C. Cheek-Framing Side Locks curving cleanly past the jawline (3 layers per side!)
for sgn in (-1.0, 1.0):
    # Main sleek cheek lock curving inward below chin
    add_sculpted_strand([
        (sgn*0.064, 0.015, 1.675), (sgn*0.102, -0.018, 1.610),
        (sgn*0.104, -0.042, 1.530), (sgn*0.092, -0.052, 1.455),
        (sgn*0.072, -0.048, 1.385), (sgn*0.058, -0.044, 1.345),
    ], 0.028, 0.034, 0.004, th_scale=0.50, samples=16)
    # Outer trailing side lock framing neck/earring
    add_sculpted_strand([
        (sgn*0.072, 0.025, 1.665), (sgn*0.112, 0.002, 1.595),
        (sgn*0.114, -0.018, 1.515), (sgn*0.104, -0.026, 1.440),
        (sgn*0.088, -0.020, 1.375),
    ], 0.024, 0.028, 0.004, th_scale=0.48, samples=14)
    # Fine wispy inner cheek strand
    add_sculpted_strand([
        (sgn*0.058, 0.008, 1.678), (sgn*0.096, -0.032, 1.608),
        (sgn*0.096, -0.055, 1.535), (sgn*0.082, -0.060, 1.470),
        (sgn*0.066, -0.055, 1.418),
    ], 0.014, 0.018, 0.003, th_scale=0.48, samples=14)

# 1D. Back Cranium / Nape Hair Locks (10 overlapping strands for lush 360° back view matching Sheet #1!)
for ang_deg in (-65, -48, -32, -18, -6, 6, 18, 32, 48, 65):
    a = math.radians(ang_deg)
    sx, sy = math.sin(a), math.cos(a)
    add_sculpted_strand([
        (sx * 0.028, 0.028 + sy * 0.025, 1.702),
        (sx * 0.092, 0.028 + sy * 0.098, 1.650),
        (sx * 0.108, 0.028 + sy * 0.116, 1.565),
        (sx * 0.094, 0.028 + sy * 0.102, 1.495),
        (sx * 0.072, 0.028 + sy * 0.078, 1.445),
    ], 0.034, 0.044, 0.007, th_scale=0.45, samples=14)

# 1E. Signature Left-Curling Curved Ahoge (curling toward character's LEFT = +X = viewer RIGHT in front view!)
add_sculpted_strand([
    (0.000, 0.018, 1.700),
    (-0.012, 0.012, 1.745),
    (0.008, 0.008, 1.792),
    (0.052, 0.006, 1.808),
    (0.082, 0.005, 1.775),
    (0.072, 0.005, 1.742),
], 0.018, 0.022, 0.003, th_scale=0.58, samples=18)

# 1F. Dual High-Tied Voluminous Wavy Twin-Tails + Beveled 3-Band Black-Purple-Black Hair Cuffs
# Swept cleanly BEHIND shoulders & jacket sleeves (Y >= +0.085 at shoulder/arm height!) ending at upper-thigh / skirt-hem (Z ~ 0.84..0.92)!
for side_idx, sgn in enumerate((1.0, -1.0)):  # +1 = Char Left, -1 = Char Right
    root = Vector((sgn * 0.102, 0.038, 1.652))
    # Hair Cuff (3 concentric beveled rings: black outer, purple center, black inner)
    cuff_dir = Vector((sgn * 0.78, 0.30, 0.55)).normalized()
    add_torus_ring(bm_hair, root + cuff_dir * (-0.009), cuff_dir, major_r=0.036, minor_r=0.0075, maj_seg=22, min_seg=10, mat_idx=1)
    add_torus_ring(bm_hair, root + cuff_dir * ( 0.000), cuff_dir, major_r=0.039, minor_r=0.0085, maj_seg=22, min_seg=10, mat_idx=2)
    add_torus_ring(bm_hair, root + cuff_dir * ( 0.009), cuff_dir, major_r=0.036, minor_r=0.0075, maj_seg=22, min_seg=10, mat_idx=1)

    # 8 sculpted wavy ribbons per twin-tail (lush S-wave silhouette matching Sheets #1/#2/#4 & Colab maquette!)
    tail_strands = [
        # 0: Primary outer sweeping wave (broadest outer silhouette)
        ([root,
          (sgn*0.185, 0.075, 1.685), (sgn*0.265, 0.115, 1.560),
          (sgn*0.330, 0.145, 1.380), (sgn*0.440, 0.155, 1.220),
          (sgn*0.485, 0.135, 1.070), (sgn*0.410, 0.115, 0.945), (sgn*0.330, 0.105, 0.880)], 0.038, 0.068, 0.006),
        # 1: Core main volume wave (deepest center body)
        ([root,
          (sgn*0.170, 0.088, 1.665), (sgn*0.240, 0.132, 1.525),
          (sgn*0.295, 0.155, 1.345), (sgn*0.385, 0.165, 1.175),
          (sgn*0.425, 0.148, 1.020), (sgn*0.345, 0.128, 0.900), (sgn*0.255, 0.118, 0.855)], 0.042, 0.074, 0.006),
        # 2: Inner counter-wave curving gracefully behind shoulder/back
        ([root,
          (sgn*0.155, 0.095, 1.648), (sgn*0.215, 0.140, 1.495),
          (sgn*0.255, 0.165, 1.310), (sgn*0.335, 0.175, 1.145),
          (sgn*0.355, 0.158, 0.995), (sgn*0.285, 0.138, 0.895), (sgn*0.220, 0.125, 0.865)], 0.036, 0.062, 0.005),
        # 3: Forward-swept accent wave (frames outer sleeve without touching!)
        ([root,
          (sgn*0.180, 0.062, 1.672), (sgn*0.255, 0.095, 1.545),
          (sgn*0.315, 0.115, 1.370), (sgn*0.405, 0.125, 1.215),
          (sgn*0.455, 0.105, 1.080), (sgn*0.395, 0.090, 0.975)], 0.030, 0.052, 0.005),
        # 4: Rear depth wave (thickens silhouette in 3/4 and Back views!)
        ([root,
          (sgn*0.160, 0.105, 1.660), (sgn*0.230, 0.162, 1.515),
          (sgn*0.285, 0.185, 1.335), (sgn*0.370, 0.195, 1.165),
          (sgn*0.400, 0.178, 1.015), (sgn*0.325, 0.158, 0.905)], 0.036, 0.062, 0.005),
        # 5: High outer flyaway curl (gives dynamic anime silhouette!)
        ([root,
          (sgn*0.195, 0.072, 1.695), (sgn*0.288, 0.108, 1.580),
          (sgn*0.365, 0.132, 1.410), (sgn*0.485, 0.145, 1.255),
          (sgn*0.525, 0.128, 1.125), (sgn*0.465, 0.112, 1.035)], 0.022, 0.036, 0.004),
        # 6: Mid-lower trailing curl tip (ends cleanly at skirt hem!)
        ([root,
          (sgn*0.165, 0.082, 1.655), (sgn*0.235, 0.125, 1.505),
          (sgn*0.275, 0.150, 1.325), (sgn*0.355, 0.162, 1.155),
          (sgn*0.380, 0.145, 0.990), (sgn*0.305, 0.125, 0.870), (sgn*0.245, 0.112, 0.825)], 0.026, 0.042, 0.004),
        # 7: Upper crown arch ribbon wrapping over hair cuff
        ([root,
          (sgn*0.175, 0.080, 1.708), (sgn*0.260, 0.122, 1.605),
          (sgn*0.325, 0.150, 1.445), (sgn*0.415, 0.160, 1.290),
          (sgn*0.465, 0.142, 1.160)], 0.024, 0.040, 0.004),
    ]
    for ctrl, wr, wm, wt in tail_strands:
        add_sculpted_strand(ctrl, wr, wm, wt, th_scale=0.58, samples=20)

hair_obj = finalize_mesh_obj("Hair_System", bm_hair, [mat_hair, mat_p3_leather, mat_p3_purple])

# ==============================================================================
# MODULE 2: OUTFIT_BUSTIER_CHOKER (Bustier + Piping + 4-Strap/X-Back Harness + Choker + Gems + Earrings)
# ==============================================================================
print("Authoring Module 2: Outfit_Bustier_Choker...")
bm_bust = bmesh.new()
uv_bust = bm_bust.loops.layers.uv.new("UVMap")
# Material slots: 0=P3_BlackLeather, 1=P3_PurpleTrim, 2=P3_SilverMetal, 3=P3_AmethystGem

# 2A. Contoured Bustier Crop Top shell sampled directly from Base_Body BVH with sweetheart neckline!
n_ang = 48
n_z = 14
bust_rings_out = []
bust_rings_in = []
for iz in range(n_z):
    tz = iz / (n_z - 1)
    r_out, r_in = [], []
    for ia in range(n_ang):
        a = 2 * math.pi * ia / n_ang  # 0=+X, -pi/2=-Y(front), +pi/2=+Y(back)
        # Sweetheart neckline at top (tz=1): higher over bust cups (|cos(a)|~0.45, front), dipping at cleavage (a=-pi/2) & straight across back
        front_w = max(0.0, -math.sin(a))
        cup_bump = math.exp(-((abs(math.cos(a)) - 0.52) / 0.34) ** 2) * front_w
        cleavage_dip = math.exp(-(math.cos(a) / 0.24) ** 2) * front_w
        z_bot = 1.125 - 0.010 * front_w  # crisp crop hem slightly above waist
        z_top = 1.280 + 0.036 * cup_bump - 0.048 * cleavage_dip - 0.022 * max(0.0, math.sin(a))
        z = z_bot + tz * (z_top - z_bot)
        # Cast ray from torso centerline (0, -0.015, z) outward to find exact body surface
        center_z = Vector((0.0, -0.012, z))
        ray_dir = Vector((math.cos(a), math.sin(a), 0.0))
        hit_loc, hit_nrm, _, _ = bvh_body.ray_cast(center_z, ray_dir, 0.45)
        if hit_loc is None:
            hit_loc, hit_nrm = project_to_body(bvh_body, center_z + ray_dir * 0.14, clearance=0.0)
        # Push cleanly outside skin (+0.0045m inner, +0.0082m outer for real solidified wall thickness!)
        out_n = (hit_nrm if hit_nrm.dot(ray_dir) > 0.1 else ray_dir).normalized()
        p_in  = hit_loc + out_n * 0.0045
        p_out = hit_loc + out_n * 0.0082
        r_in.append(bm_bust.verts.new(p_in))
        r_out.append(bm_bust.verts.new(p_out))
    bust_rings_in.append(r_in)
    bust_rings_out.append(r_out)

# Connect bustier outer & inner shells cleanly in sleek glossy black leather + razor-thin sculpted purple piping!
for iz in range(n_z - 1):
    for ia in range(n_ang):
        ian = (ia + 1) % n_ang
        f_out = bm_bust.faces.new((bust_rings_out[iz][ia], bust_rings_out[iz][ian], bust_rings_out[iz+1][ian], bust_rings_out[iz+1][ia]))
        f_out.material_index = 0; f_out.smooth = True
        f_in = bm_bust.faces.new((bust_rings_in[iz][ian], bust_rings_in[iz][ia], bust_rings_in[iz+1][ia], bust_rings_in[iz+1][ian]))
        f_in.material_index = 0; f_in.smooth = True
for ia in range(n_ang):
    ian = (ia + 1) % n_ang
    f_top = bm_bust.faces.new((bust_rings_out[-1][ia], bust_rings_out[-1][ian], bust_rings_in[-1][ian], bust_rings_in[-1][ia]))
    f_top.material_index = 1; f_top.smooth = True
    f_bot = bm_bust.faces.new((bust_rings_in[0][ia], bust_rings_in[0][ian], bust_rings_out[0][ian], bust_rings_out[0][ia]))
    f_bot.material_index = 1; f_bot.smooth = True

# Sleek sculpted purple piping strips: CLEAR DOUBLE parallel upper sweetheart neckline (11 mm separation!) + SINGLE bottom crop hem + slim vertical boning!
for ring_idx in (-1, -2, 0):
    pipe_pts = [v.co.copy() for v in bust_rings_out[ring_idx]]
    if ring_idx == -2:
        # Second parallel neckline piping cleanly 11 mm below top edge so BOTH parallel purple lines read distinctly!
        pipe_pts = [bust_rings_out[-1][ia].co.lerp(bust_rings_out[-3][ia].co, 0.65) for ia in range(n_ang)]
    add_surface_strap(bm_bust, bvh_body, pipe_pts, width=0.0044, thickness=0.0028, clearance=0.0094, closed=True, mat_idx=1)

# Slim vertical purple boning seams (2 symmetric pairs front + 2 pairs back!)
for ia_bone in (32, 40, 8, 16):
    b_pts = [bust_rings_out[iz][ia_bone].co.copy() for iz in range(n_z)]
    add_surface_strap(bm_bust, bvh_body, b_pts, width=0.0038, thickness=0.0020, clearance=0.0086, mat_idx=1)

# 2B. Front Center Silver Zipper (LOCKED X=0!) + Pull + 4 Horizontal Midriff Micro-Straps with Silver Buckles
zip_pts = [(0.0, -0.16, 1.116 + 0.115 * (i / 10)) for i in range(11)]
add_surface_strap(bm_bust, bvh_body, zip_pts, width=0.0080, thickness=0.0030, clearance=0.0092, mat_idx=2, lock_x_zero=True)
# Back center zipper/seam (LOCKED X=0!)
bzip_pts = [(0.0, 0.08, 1.128 + 0.125 * (i / 10)) for i in range(11)]
add_surface_strap(bm_bust, bvh_body, bzip_pts, width=0.0055, thickness=0.0025, clearance=0.0090, mat_idx=2, lock_x_zero=True)

# 4 horizontal midriff micro-straps + silver rectangular buckles flanking front zipper
for z_m in (1.142, 1.174):
    for sgn in (-1.0, 1.0):
        m_pts = [(sgn * (0.012 + 0.056 * (i / 5)), -0.15, z_m) for i in range(6)]
        sn, nrms = add_surface_strap(bm_bust, bvh_body, m_pts, width=0.010, thickness=0.0028, clearance=0.0090, mat_idx=0)
        add_buckle(bm_bust, sn[3], nrms[3], Vector((sgn, 0, 0)), width=0.013, height=0.014, bar_t=0.0022, depth=0.004, mat_idx=2)

# 2C. Sleek Anatomical Glossy Black Leather Choker + Pointed V Front Tab + Rear Silver Clasp + O-Ring + Diamond Pendant + Razor-Straight Sternum Strap + Center Heart Crystal!
ch_n = 32
ch_cy = 0.027
ch_rx, ch_ry = 0.048, 0.050
ch_out_b, ch_out_t, ch_in_b, ch_in_t = [], [], [], []
for i in range(ch_n):
    a = 2 * math.pi * i / ch_n
    ca, sa = math.cos(a), math.sin(a)
    # Crisp pointed V-point front collar tab dip (-Y, sa < -0.45) matching Sheets #2/#4!
    v_dip = 0.022 * max(0.0, (-sa - 0.45) / 0.55) ** 1.35
    zb = 1.422 - v_dip
    zt = 1.448
    nrm = Vector((ca, sa, 0)).normalized()
    p_in = Vector((ca * ch_rx, ch_cy + sa * ch_ry, 0.0))
    p_out = p_in + nrm * 0.0045
    ch_in_b.append(bm_bust.verts.new(Vector((p_in.x, p_in.y, zb))))
    ch_in_t.append(bm_bust.verts.new(Vector((p_in.x, p_in.y, zt))))
    ch_out_b.append(bm_bust.verts.new(Vector((p_out.x, p_out.y, zb))))
    ch_out_t.append(bm_bust.verts.new(Vector((p_out.x, p_out.y, zt))))
for i in range(ch_n):
    inext = (i + 1) % ch_n
    for quad in [
        (ch_out_b[i], ch_out_b[inext], ch_out_t[inext], ch_out_t[i]),
        (ch_in_b[inext], ch_in_b[i], ch_in_t[i], ch_in_t[inext]),
        (ch_out_t[i], ch_out_t[inext], ch_in_t[inext], ch_in_t[i]),
        (ch_in_b[i], ch_in_b[inext], ch_out_b[inext], ch_out_b[i]),
    ]:
        f = bm_bust.faces.new(quad); f.material_index = 0; f.smooth = True

front_choker_p = Vector((0.0, ch_cy - ch_ry - 0.0085, 1.410))
rear_choker_p  = Vector((0.0, ch_cy + ch_ry + 0.0050, 1.435))
add_buckle(bm_bust, rear_choker_p, Vector((0, 1, 0)), Vector((1, 0, 0)), width=0.017, height=0.020, bar_t=0.0028, depth=0.0045, mat_idx=2)
# Silver O-ring cleanly proud in front of choker V-tab
add_torus_ring(bm_bust, front_choker_p + Vector((0, -0.012, -0.002)), Vector((0, -1, 0)), major_r=0.0092, minor_r=0.0024, maj_seg=16, min_seg=8, mat_idx=2)
# Hanging faceted amethyst diamond pendant PROUDLY IN FRONT (-Y) of sternum strap (zero clipping!) + silver bail!
add_torus_ring(bm_bust, front_choker_p + Vector((0, -0.018, -0.016)), Vector((1, 0, 0)), major_r=0.0038, minor_r=0.0012, maj_seg=10, min_seg=6, mat_idx=2)
add_faceted_diamond(bm_bust, front_choker_p + Vector((0, -0.022, -0.032)), rx=0.0105, ry=0.0065, rz=0.0185, mat_idx=3)
# RAZOR-STRAIGHT Vertical black leather sternum strap (LOCKED X=0!) neatly behind the proud diamond pendant -> heart crystal!
sternum_pts = []
for i in range(13):
    t = i / 12.0
    zs = 1.408 - 0.166 * t
    ys = -0.036 * (1 - t) + (-0.155) * t
    sternum_pts.append((0.0, ys, zs))
add_surface_strap(bm_bust, bvh_body, sternum_pts, width=0.0090, thickness=0.0030, clearance=0.0085, mat_idx=0, lock_x_zero=True)
# Center cleavage faceted amethyst heart crystal with prominent crisp silver bezel frame (LOCKED X=0!)
heart_p, _ = project_to_body(bvh_body, Vector((0.0, -0.16, 1.242)), clearance=0.016)
heart_p.x = 0.0
add_faceted_heart_crystal(bm_bust, heart_p, scale=0.024, mat_idx_gem=3, mat_idx_bezel=2)
add_torus_ring(bm_bust, heart_p + Vector((0, 0.003, 0.0)), Vector((0, -1, 0)), major_r=0.0165, minor_r=0.0026, maj_seg=20, min_seg=8, mat_idx=2)

# 2D. Four Upper-Chest Harness Straps (2 Outer Vertical Double-Buckled + 2 Inner Diagonal Cup-to-Choker -> Crossed X-Back Harness!)
for sgn in (-1.0, 1.0):
    # Outer vertical shoulder strap (front bustier top -> over shoulder -> crosses to opposite back bustier rim!)
    outer_pts = [
        (sgn*0.095, -0.15, 1.292),
        (sgn*0.096, -0.13, 1.325),
        (sgn*0.098, -0.09, 1.362),
        (sgn*0.098, -0.03, 1.392),
        (sgn*0.092,  0.025, 1.398),
        (sgn*0.082,  0.072, 1.375),
        (sgn*0.045,  0.085, 1.325),
        (0.0,        0.085, 1.285),
        (-sgn*0.048, 0.082, 1.252),
    ]
    sn_o, nr_o = add_surface_strap(bm_bust, bvh_body, outer_pts, width=0.015, thickness=0.0035, clearance=0.0045, mat_idx=0)
    # TWO beveled silver rectangular buckles/sliders on each front outer shoulder strap!
    add_buckle(bm_bust, sn_o[1], nr_o[1], Vector((0, 0, 1)), width=0.019, height=0.014, bar_t=0.0026, depth=0.0045, mat_idx=2)
    add_buckle(bm_bust, sn_o[2], nr_o[2], Vector((0, 0, 1)), width=0.019, height=0.014, bar_t=0.0026, depth=0.0045, mat_idx=2)

    # Inner diagonal strap connecting upper bustier cup directly up into sides of black choker!
    inner_pts = [
        (sgn*0.070, -0.16, 1.295),
        (sgn*0.062, -0.13, 1.330),
        (sgn*0.052, -0.08, 1.368),
        (sgn*0.042, -0.04, 1.402),
        (sgn*0.036, -0.01, 1.428),
    ]
    add_surface_strap(bm_bust, bvh_body, inner_pts, width=0.011, thickness=0.0032, clearance=0.0048, mat_idx=0)

# 2E. Faceted Amethyst Diamond Drop Earrings on delicate silver hooks (both earlobes!)
for sgn in (-1.0, 1.0):
    ear_p = Vector((sgn * 0.095, 0.012, 1.498))
    add_torus_ring(bm_bust, ear_p, Vector((sgn, 0, 0)), major_r=0.0055, minor_r=0.0012, maj_seg=12, min_seg=6, mat_idx=2)
    add_faceted_diamond(bm_bust, ear_p + Vector((0, 0, -0.022)), rx=0.0065, ry=0.0045, rz=0.015, mat_idx=3)

bustier_obj = finalize_mesh_obj("Outfit_Bustier_Choker", bm_bust, [mat_p3_leather, mat_p3_purple, mat_p3_silver, mat_p3_amethyst])

# ==============================================================================
# MODULE 3: OUTFIT_SKIRT_BELT_STRAPS (22-Pleat Tartan Skirt + Double Belt + 4 Hip Chains + ThighGarter_R)
# ==============================================================================
print("Authoring Module 3: Outfit_Skirt_Belt_Straps...")
bm_skirt = bmesh.new()
uv_skirt = bm_skirt.loops.layers.uv.new("UVMap")
# Material slots: 0=P3_PlaidSkirt, 1=P3_BlackLeather, 2=P3_SilverMetal

# 3A. High-Waisted 22-Knife-Pleat Mini Skirt (360° continuous, 10 vertical bending loops, real thickness!)
N_PLEATS = 22
SEGS_PER_PLEAT = 3  # ridge, crisp knife crease, valley
N_RING_U = N_PLEATS * SEGS_PER_PLEAT  # 66 radial verts per ring
N_RING_Z = 10
z_waist_top = 1.075
z_skirt_hem = 0.745

sk_out_rings, sk_in_rings = [], []
for iz in range(N_RING_Z):
    tz = iz / (N_RING_Z - 1)  # 0=waist, 1=hem
    z = z_waist_top + tz * (z_skirt_hem - z_waist_top)
    # Waist elliptical core (~0.105 x 0.086) flaring gracefully over hips to (~0.218 x 0.175) at hem matching Sheet #2/#4!
    rx_base = 0.106 + 0.112 * (tz ** 0.85)
    ry_base = 0.085 + 0.094 * (tz ** 0.85)
    cy = -0.022 + 0.020 * tz  # tracks hip/glute center Y cleanly
    pleat_amp = 0.004 + 0.019 * (tz ** 0.9)  # crisp knife pleats deepen smoothly toward hem!
    r_out, r_in = [], []
    for iu in range(N_RING_U):
        p_phase = iu % SEGS_PER_PLEAT
        # Sawtooth knife-pleat radial wave
        ang = 2 * math.pi * iu / N_RING_U
        if p_phase == 0:
            dr = pleat_amp
            da = 0.0
        elif p_phase == 1:
            dr = -pleat_amp * 0.85
            da = -0.018 * tz  # crisp overlapping knife fold angle!
        else:
            dr = 0.0
            da = 0.0
        a2 = ang + da
        x = (rx_base + dr) * math.cos(a2)
        y = cy + (ry_base + dr * 0.92) * math.sin(a2)
        # Ensure skirt never clips inside hips/thighs by checking BVH at upper half
        p_test = Vector((x, y, z))
        if tz < 0.65:
            loc, nrm, _, dist = bvh_body.find_nearest(p_test)
            if loc is not None:
                v_from_c = Vector((x, y - cy, 0.0))
                v_body = Vector((loc.x, loc.y - cy, 0.0))
                if v_from_c.length < v_body.length + 0.012:
                    push = (v_body.length + 0.014) / max(v_from_c.length, 1e-4)
                    x *= push
                    y = cy + (y - cy) * push
        # Inward wall offset for real cloth thickness (0.0028m)
        rad_dir = Vector((math.cos(a2), math.sin(a2), 0.0))
        r_out.append(bm_skirt.verts.new(Vector((x, y, z))))
        r_in.append(bm_skirt.verts.new(Vector((x, y, z)) - rad_dir * 0.0030))
    sk_out_rings.append(r_out)
    sk_in_rings.append(r_in)

for iz in range(N_RING_Z - 1):
    va = iz / (N_RING_Z - 1)
    vb = (iz + 1) / (N_RING_Z - 1)
    for iu in range(N_RING_U):
        iun = (iu + 1) % N_RING_U
        ua = iu / N_RING_U
        ub = (iu + 1) / N_RING_U
        f_o = bm_skirt.faces.new((sk_out_rings[iz][iu], sk_out_rings[iz+1][iu], sk_out_rings[iz+1][iun], sk_out_rings[iz][iun]))
        f_o.material_index = 0; f_o.smooth = False  # crisp knife-pleat crease!
        for lp, uv in zip(f_o.loops, [(ua, va), (ua, vb), (ub, vb), (ub, va)]):
            lp[uv_skirt].uv = uv
        f_i = bm_skirt.faces.new((sk_in_rings[iz][iun], sk_in_rings[iz+1][iun], sk_in_rings[iz+1][iu], sk_in_rings[iz][iu]))
        f_i.material_index = 0; f_i.smooth = False
        for lp, uv in zip(f_i.loops, [(ub, va), (ub, vb), (ua, vb), (ua, va)]):
            lp[uv_skirt].uv = uv
# Hem rim & waist rim
for iu in range(N_RING_U):
    iun = (iu + 1) % N_RING_U
    f_hem = bm_skirt.faces.new((sk_out_rings[-1][iu], sk_in_rings[-1][iu], sk_in_rings[-1][iun], sk_out_rings[-1][iun]))
    f_hem.material_index = 0; f_hem.smooth = False
    f_wst = bm_skirt.faces.new((sk_in_rings[0][iu], sk_out_rings[0][iu], sk_out_rings[0][iun], sk_in_rings[0][iun]))
    f_wst.material_index = 0; f_wst.smooth = False

# 3B. Double-Layered Glossy Black Leather Waist Belt + Dual Silver Center Buckles + Eyelets + 4 O-Rings!
for b_idx, zb in enumerate((1.066, 1.032)):
    rx_b = 0.114 + 0.012 * b_idx
    ry_b = 0.092 + 0.010 * b_idx
    belt_pts = [(rx_b * math.cos(2*math.pi*i/36), -0.020 + ry_b * math.sin(2*math.pi*i/36), zb) for i in range(36)]
    # Build solid belt directly around skirt top (clearance off skirt!)
    rings_b = []
    for i, p in enumerate(belt_pts):
        p = Vector(p)
        nrm = Vector((math.cos(2*math.pi*i/36), math.sin(2*math.pi*i/36), 0.0)).normalized()
        hw = 0.0135
        ht = 0.0055
        rings_b.append((
            bm_skirt.verts.new(p + Vector((0, 0, -hw))),
            bm_skirt.verts.new(p + Vector((0, 0, -hw)) + nrm * ht),
            bm_skirt.verts.new(p + Vector((0, 0,  hw)) + nrm * ht),
            bm_skirt.verts.new(p + Vector((0, 0,  hw))),
        ))
    for i in range(36):
        r0, r1 = rings_b[i], rings_b[(i+1)%36]
        for j in range(4):
            jn = (j+1)%4
            f = bm_skirt.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            f.material_index = 1; f.smooth = True
    # Front center silver buckle on EACH belt tier
    front_c = Vector((0.0, -0.020 - ry_b - 0.005, zb))
    add_buckle(bm_skirt, front_c, Vector((0, -1, 0)), Vector((1, 0, 0)), width=0.030, height=0.029, bar_t=0.0042, depth=0.007, mat_idx=2)
    # Spaced silver eyelets along front-sides of belt
    for ang_deg in (-135, -118, -62, -45, 45, 135):
        a = math.radians(ang_deg)
        ep = Vector(((rx_b + 0.0062)*math.cos(a), -0.020 + (ry_b + 0.0062)*math.sin(a), zb))
        add_torus_ring(bm_skirt, ep, Vector((math.cos(a), math.sin(a), 0)), major_r=0.0036, minor_r=0.0012, maj_seg=10, min_seg=5, mat_idx=2)

# 4 Lower-Belt Silver O-Rings (2 front-lateral, 2 rear-lateral) + Symmetrical Draped Double Silver Hip Chains!
for sgn in (-1.0, 1.0):
    p_front_o = Vector((sgn * 0.075, -0.106, 1.010))
    p_rear_o  = Vector((sgn * 0.088,  0.078, 1.010))
    add_torus_ring(bm_skirt, p_front_o, Vector((sgn*0.5, -0.86, 0)), major_r=0.010, minor_r=0.0024, maj_seg=16, min_seg=7, mat_idx=2)
    add_torus_ring(bm_skirt, p_rear_o,  Vector((sgn*0.5,  0.86, 0)), major_r=0.010, minor_r=0.0024, maj_seg=16, min_seg=7, mat_idx=2)
    # Upper & lower draped hip chains curving cleanly OUTSIDE skirt pleats around each hip!
    for sag_z, r_push in ((0.095, 0.020), (0.140, 0.034)):
        c_pts = []
        for k in range(13):
            t = k / 12.0
            # Sweep angle from front-lateral (-62° or -118°) around outer hip to rear-lateral (+62° or +118°)
            if sgn > 0:
                ang = math.radians(-58 + t * 116)
            else:
                ang = math.radians(-122 - t * 116)
            dip = math.sin(math.pi * t)
            zc = 1.006 - sag_z * dip
            # Skirt outer radius at zc + clear offset so chains NEVER clip pleats!
            tz_s = max(0.0, min(1.0, (z_waist_top - zc) / (z_waist_top - z_skirt_hem)))
            rx_c = 0.116 + 0.122 * (tz_s ** 0.85) + r_push
            ry_c = 0.096 + 0.102 * (tz_s ** 0.85) + r_push * 0.85
            c_pts.append(Vector((rx_c * math.cos(ang), -0.020 + 0.020*tz_s + ry_c * math.sin(ang), zc)))
        add_chain_curve(bm_skirt, c_pts, link_r=0.0052, wire_r=0.0016, mat_idx=2)

# 3C. Outfit_ThighGarter_R (CANONICAL ASYMMETRY: Char Right Upper Thigh -X ONLY! Two buckled straps + eyelets)
for zg in (0.718, 0.672):
    g_pts = []
    for i in range(24):
        a = 2 * math.pi * i / 24
        g_pts.append((-0.075 + 0.068 * math.cos(a), -0.008 + 0.068 * math.sin(a), zg))
    sn_g, nr_g = add_surface_strap(bm_skirt, bvh_body, g_pts, width=0.017, thickness=0.0040, clearance=0.0038, closed=True, mat_idx=1)
    # Front-facing silver buckle (index 18 is -Y front!)
    add_buckle(bm_skirt, sn_g[18], nr_g[18], Vector((1, 0, 0)), width=0.022, height=0.021, bar_t=0.0030, depth=0.0055, mat_idx=2)
    # Silver eyelets flanking buckle
    for idx_e in (16, 17, 19, 20):
        add_torus_ring(bm_skirt, sn_g[idx_e] + nr_g[idx_e] * 0.0045, nr_g[idx_e], major_r=0.0032, minor_r=0.0011, maj_seg=10, min_seg=5, mat_idx=2)

skirt_obj = finalize_mesh_obj("Outfit_Skirt_Belt_Straps", bm_skirt, [mat_p3_plaid, mat_p3_leather, mat_p3_silver])

# ==============================================================================
# MODULE 4: OUTFIT_ARMSTRAPS_R (INDEPENDENT STANDALONE OBJECT for Jacket_ON <-> Jacket_OFF toggle!)
# ==============================================================================
print("Authoring Module 4: Outfit_ArmStraps_R (Standalone Toggle Object)...")
bm_arms = bmesh.new()
# Material slots: 0=P3_BlackLeather, 1=P3_SilverMetal
# Right upper arm in T-Pose runs along -X at X in [-0.21, -0.31], center Y=0.026, Z=1.385
for xa in (-0.232, -0.278):
    a_pts = []
    for i in range(20):
        ang = 2 * math.pi * i / 20
        a_pts.append((xa, 0.025 + 0.055 * math.cos(ang), 1.385 + 0.055 * math.sin(ang)))
    sn_a, nr_a = add_surface_strap(bm_arms, bvh_body, a_pts, width=0.017, thickness=0.0046, clearance=0.0068, closed=True, mat_idx=0)
    # Front-facing silver buckle (ang = pi -> -Y front, index 10!)
    add_buckle(bm_arms, sn_a[10], nr_a[10], Vector((0, 0, 1)), width=0.021, height=0.020, bar_t=0.0028, depth=0.0055, mat_idx=1)

armstraps_obj = finalize_mesh_obj("Outfit_ArmStraps_R", bm_arms, [mat_p3_leather, mat_p3_silver])

# ==============================================================================
# MODULE 5: OUTFIT_BOOTS (Grounded min_z == 0.000m, Purple Platform + Dark Tread + Piping + Outer Buckles)
# ==============================================================================
print("Authoring Module 5: Outfit_Boots...")
bm_boots = bmesh.new()
# Material slots: 0=P3_BlackLeather, 1=P3_PurpleTrim, 2=P3_DarkTread, 3=P3_SilverMetal

for sgn in (-1.0, 1.0):  # -1 = Right boot, +1 = Left boot
    # Find exact foot X center from Base_Body foot vertices
    f_vs = [v.co for v in body.data.vertices if v.co.z < 0.16 and (v.co.x * sgn > 0.01)]
    fx_c = sum(v.x for v in f_vs) / len(f_vs)
    fy_min = min(v.y for v in f_vs)  # toe tip (-Y)
    fy_max = max(v.y for v in f_vs)  # heel (+Y)

    # 5A. Boot Lower Sole & Platform Block (Z=0.000 dark tread -> Z=0.014..0.058 vibrant purple platform!)
    sole_levels = [
        (0.000, 0.96, 2),  # bottom lugged tread FLAT at Z = 0.000!
        (0.014, 1.02, 2),  # tread shoulder
        (0.016, 1.03, 1),  # purple platform lower bevel
        (0.054, 1.04, 1),  # purple platform upper edge
        (0.060, 0.99, 0),  # black leather welt seam
    ]
    n_s = 28
    sole_rings = []
    y_mid = 0.5 * (fy_min + fy_max) - 0.008
    half_len = 0.5 * (fy_max - fy_min) + 0.018
    half_wid = 0.052
    for z_lv, sc_lv, _ in sole_levels:
        ring = []
        for i in range(n_s):
            a = 2 * math.pi * i / n_s
            ca, sa = math.cos(a), math.sin(a)
            # Rounded combat-boot footprint: wider rounded toe (-Y, sa<0), sculpted heel (+Y, sa>0), slight arch pinch
            w_mod = 1.08 if sa < -0.2 else (0.94 if sa > 0.3 else 0.90)
            px = fx_c + ca * half_wid * w_mod * sc_lv
            py = y_mid + sa * half_len * sc_lv
            ring.append(bm_boots.verts.new(Vector((px, py, z_lv))))
        sole_rings.append(ring)

    # Flat bottom tread cap at exact Z = 0.000!
    v_bot_c = bm_boots.verts.new(Vector((fx_c, y_mid, 0.000)))
    for i in range(n_s):
        inext = (i + 1) % n_s
        f = bm_boots.faces.new((v_bot_c, sole_rings[0][inext], sole_rings[0][i]))
        f.material_index = 2; f.smooth = False
    for il in range(len(sole_levels) - 1):
        mi = sole_levels[il][2] if il < 2 else sole_levels[il][2]
        if il == 0: mi = 2
        elif il in (1, 2): mi = 1
        else: mi = 0
        for i in range(n_s):
            inext = (i + 1) % n_s
            f = bm_boots.faces.new((sole_rings[il][i], sole_rings[il][inext], sole_rings[il+1][inext], sole_rings[il+1][i]))
            f.material_index = mi; f.smooth = True

    # 5B. Upper Boot Toe Box + Contoured Ankle Shaft (Z=0.060 -> Z=0.252) with SLEEK narrow curved purple vamp piping!
    upper_levels = [
        # (z, y_front, y_back, half_w)
        (0.060, fy_min - 0.017, fy_max + 0.016, 0.051),
        (0.098, fy_min - 0.014, fy_max + 0.014, 0.049),
        (0.114, fy_min + 0.008, fy_max + 0.012, 0.048),  # narrow 8 mm curved purple vamp piping bottom
        (0.122, fy_min + 0.018, fy_max + 0.012, 0.048),  # narrow 8 mm curved purple vamp piping top!
        (0.155, -0.042,         fy_max + 0.010, 0.049),
        (0.195, -0.036,         fy_max + 0.009, 0.051),
        (0.238, -0.034,         fy_max + 0.008, 0.054),
        (0.252, -0.034,         fy_max + 0.008, 0.056),  # slim purple top collar edge!
    ]
    up_rings = [sole_rings[-1]]
    for z_u, yf, yb, hw in upper_levels[1:]:
        yc = 0.5 * (yf + yb)
        hl = 0.5 * (yb - yf)
        ring = []
        for i in range(n_s):
            a = 2 * math.pi * i / n_s
            px = fx_c + math.cos(a) * hw
            py = yc + math.sin(a) * hl
            pz = z_u
            if z_u in (0.114, 0.122) and math.sin(a) < -0.2:
                pz -= 0.010 * (-math.sin(a))
            ring.append(bm_boots.verts.new(Vector((px, py, pz))))
        up_rings.append(ring)

    # Inner collar tuck so top of boot has real cuff thickness
    inner_top = []
    for v in up_rings[-1]:
        d = Vector((v.co.x - fx_c, v.co.y - 0.015, 0.0))
        inner_top.append(bm_boots.verts.new(v.co - d.normalized() * 0.008 + Vector((0, 0, -0.018))))

    for il in range(len(up_rings) - 1):
        is_vamp = (il == 2)  # sleek 8 mm curved piping band ONLY!
        is_collar = (il == len(up_rings) - 2)
        for i in range(n_s):
            inext = (i + 1) % n_s
            a_mid = 2 * math.pi * (i + 0.5) / n_s
            # Slim purple front placket trim & rear vertical heel seam
            is_placket = (il >= 3) and (math.sin(a_mid) < -0.95)
            is_rear_seam = (il >= 1) and (math.sin(a_mid) > 0.94)
            is_front_vamp = is_vamp and (math.sin(a_mid) < -0.15)
            mi = 1 if (is_collar or is_placket or is_rear_seam or is_front_vamp) else 0
            f = bm_boots.faces.new((up_rings[il][i], up_rings[il][inext], up_rings[il+1][inext], up_rings[il+1][i]))
            f.material_index = mi; f.smooth = True

    for i in range(n_s):
        inext = (i + 1) % n_s
        f = bm_boots.faces.new((up_rings[-1][i], up_rings[-1][inext], inner_top[inext], inner_top[i]))
        f.material_index = 1; f.smooth = True

    # Rear ankle pull-tab loop at back of boot collar
    add_box_oriented(bm_boots, Vector((fx_c, fy_max + 0.011, 0.258)), Vector((1,0,0)), Vector((0,0,1)), Vector((0,1,0)), 0.016, 0.022, 0.006, mat_idx=1)

    # 5C. Dual Horizontal Ankle Straps with LATERALLY OUTWARD-FACING Silver Rectangular Buckles!
    for z_st in (0.172, 0.218):
        st_rings = []
        hw_s = 0.056 if z_st > 0.20 else 0.053
        yc_s = 0.018
        hl_s = 0.054
        for i in range(24):
            a = 2 * math.pi * i / 24
            p = Vector((fx_c + math.cos(a)*hw_s, yc_s + math.sin(a)*hl_s, z_st))
            n = Vector((math.cos(a), math.sin(a), 0)).normalized()
            st_rings.append((
                bm_boots.verts.new(p + Vector((0,0,-0.011))),
                bm_boots.verts.new(p + Vector((0,0,-0.011)) + n*0.0055),
                bm_boots.verts.new(p + Vector((0,0, 0.011)) + n*0.0055),
                bm_boots.verts.new(p + Vector((0,0, 0.011))),
            ))
        for i in range(24):
            r0, r1 = st_rings[i], st_rings[(i+1)%24]
            for j in range(4):
                jn = (j+1)%4
                f = bm_boots.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                f.material_index = 0; f.smooth = True
        # Outward lateral silver buckle (+X for left boot, -X for right boot!)
        b_loc = Vector((fx_c + sgn * (hw_s + 0.006), yc_s - 0.006, z_st))
        add_buckle(bm_boots, b_loc, Vector((sgn, 0, 0)), Vector((0, -1, 0)), width=0.024, height=0.025, bar_t=0.0036, depth=0.007, mat_idx=3)

boots_obj = finalize_mesh_obj("Outfit_Boots", bm_boots, [mat_p3_leather, mat_p3_purple, mat_p3_tread, mat_p3_silver])

# ==============================================================================
# MODULE 6: OUTFIT_JACKET_UNIT7 (Toggleable Off-Shoulder Cropped Techwear Bomber Jacket!)
# ==============================================================================
print("Authoring Module 6: Outfit_Jacket_Unit7 (Toggleable Module)...")
bm_jkt = bmesh.new()
uv_jkt = bm_jkt.loops.layers.uv.new("UVMap")
# Material slots: 0=P3_JacketShell, 1=P3_PurpleLining, 2=P3_PurpleTrim, 3=P3_SilverMetal

# 6A. Cropped Off-Shoulder Torso Wrap (Tailored sleek bomber silhouette — softly rolled off-shoulder lapels, NO blocky white bars!)
n_ja = 36
n_jz = 10
j_out, j_in = [], []
for iz in range(n_jz):
    tz = iz / (n_jz - 1)
    z = 1.124 + tz * 0.172  # sleek cropped bodice height matching Sheet #4 without rigid high flaps!
    puff = math.sin(math.pi * tz)
    rx = 0.136 + 0.022 * puff + 0.016 * tz
    ry_b = 0.092 + 0.020 * puff + 0.010 * tz
    ro, ri = [], []
    for ia in range(n_ja):
        ta = ia / (n_ja - 1)
        ang = math.radians(-46.0 + ta * 272.0)  # wide front opening exposing bustier & harness 100%!
        edge_fac = max(0.0, 1.0 - min(ta, 1.0 - ta) / 0.16)
        flare = 0.016 * edge_fac * (tz ** 1.3)
        px = (rx + flare) * math.cos(ang)
        py = -0.006 + (ry_b + flare * 0.45) * math.sin(ang)
        pz = z - 0.016 * edge_fac * (1.0 - tz)
        nrm = Vector((math.cos(ang), math.sin(ang), 0.0)).normalized()
        ro.append(bm_jkt.verts.new(Vector((px, py, pz)) + nrm * 0.0070))
        ri.append(bm_jkt.verts.new(Vector((px, py, pz))))
    j_out.append(ro)
    j_in.append(ri)

for iz in range(n_jz - 1):
    for ia in range(n_ja - 1):
        ta_m = (ia + 0.5) / (n_ja - 1)
        # Soft curved purple folded lapel strictly on upper front corner
        is_lapel = (iz >= n_jz - 3) and (ta_m < 0.12 or ta_m > 0.88)
        f_o = bm_jkt.faces.new((j_out[iz][ia], j_out[iz][ia+1], j_out[iz+1][ia+1], j_out[iz+1][ia]))
        f_o.material_index = 1 if is_lapel else 0  # sleek black front (zipper is ONLY the thin silver rim f_e!)
        f_o.smooth = True
        f_i = bm_jkt.faces.new((j_in[iz][ia+1], j_in[iz][ia], j_in[iz+1][ia], j_in[iz+1][ia+1]))
        f_i.material_index = 1
        f_i.smooth = True

for ia in range(n_ja - 1):
    f_t = bm_jkt.faces.new((j_out[-1][ia], j_out[-1][ia+1], j_in[-1][ia+1], j_in[-1][ia]))
    f_t.material_index = 1; f_t.smooth = True
    f_b = bm_jkt.faces.new((j_in[0][ia], j_in[0][ia+1], j_out[0][ia+1], j_out[0][ia]))
    f_b.material_index = 0; f_b.smooth = True
for iz in range(n_jz - 1):
    for edge_i in (0, n_ja - 1):
        if edge_i == 0:
            f_e = bm_jkt.faces.new((j_in[iz][0], j_out[iz][0], j_out[iz+1][0], j_in[iz+1][0]))
        else:
            f_e = bm_jkt.faces.new((j_out[iz][-1], j_in[iz][-1], j_in[iz+1][-1], j_out[iz+1][-1]))
        f_e.material_index = 3; f_e.smooth = False

# Folded Lapel Silver Snap Buttons (2 per lapel!)
for sgn in (-1.0, 1.0):
    for zb_s in (1.268, 1.236):
        snap_p = Vector((sgn * 0.130, -0.095, zb_s))
        add_torus_ring(bm_jkt, snap_p, Vector((sgn*0.45, -0.89, 0)), major_r=0.0048, minor_r=0.0018, maj_seg=12, min_seg=6, mat_idx=3)

# 6B. Continuous Bridged Off-Shoulder Techwear Bomber Sleeves + Ribbed Knit Cuffs + Proud Outer Sleeve Graphic Patches!
for sgn in (-1.0, 1.0):
    n_sl_x = 20  # 20 rings: continuous bridge from torso side (0.138) through off-shoulder cuff -> tailored ribbed wrist cuff (0.562)!
    n_sl_a = 24
    sl_out, sl_in = [], []
    xs_sl = [0.138 + (0.562 - 0.138) * (i / (n_sl_x - 1)) for i in range(n_sl_x)]
    for ix, ax_pos in enumerate(xs_sl):
        tx = ix / (n_sl_x - 1)
        # Continuous raglan/underarm bridge at tx < 0.14 tucked smoothly into torso wall -> tailored bomber puff -> fitted 0.032m ribbed knit cuff!
        if tx < 0.14:
            u = tx / 0.14
            rad = 0.052 + 0.015 * u
        elif tx < 0.50:
            u = (tx - 0.14) / 0.36
            rad = 0.067 + 0.008 * math.sin(math.pi * u)
        elif tx < 0.84:
            u = (tx - 0.50) / 0.34
            rad = 0.065 + 0.009 * math.sin(math.pi * u)
        elif tx < 0.91:
            u = (tx - 0.84) / 0.07
            rad = 0.065 * (1 - u) + 0.033 * u  # crisp bomber gather into ribbed cuff!
        else:
            rad = 0.033  # fitted black ribbed knit wrist cuff hugging wrist cleanly!
        # Follow arm centerline smoothly from shoulder gusset down to wrist
        cz = 1.335 * (1 - min(1.0, tx / 0.18)) + 1.375 * min(1.0, tx / 0.18) - 0.012 * math.sin(math.pi * tx)
        cy = 0.026
        ro, ri = [], []
        for ia in range(n_sl_a):
            a = 2 * math.pi * ia / n_sl_a
            droop = -0.008 * max(0.0, -math.sin(a)) * math.sin(math.pi * tx)
            crease = 0.0028 * math.sin(tx * 18.0) * math.sin(math.pi * tx) if tx < 0.86 else 0.0012 * math.sin(a * 12.0)
            nrm = Vector((0.0, math.cos(a), math.sin(a)))
            # On inner bridge rings (tx < 0.14), angle top down smoothly off-shoulder so shoulders stay bare while armpit/underarm stays 100% continuous!
            z_off = math.sin(a) * (rad + crease) + droop
            if tx < 0.14 and math.sin(a) > 0.0:
                z_off *= (0.45 + 0.55 * (tx / 0.14))
            p_c = Vector((sgn * ax_pos, cy + math.cos(a) * (rad + crease), cz + z_off))
            ro.append(bm_jkt.verts.new(p_c))
            ri.append(bm_jkt.verts.new(p_c - nrm * 0.0048))
        sl_out.append(ro)
        sl_in.append(ri)

    for ix in range(n_sl_x - 1):
        is_rib_cuff = (ix >= n_sl_x - 3)
        for ia in range(n_sl_a):
            ian = (ia + 1) % n_sl_a
            if sgn > 0:
                f_o = bm_jkt.faces.new((sl_out[ix][ia], sl_out[ix+1][ia], sl_out[ix+1][ian], sl_out[ix][ian]))
                f_i = bm_jkt.faces.new((sl_in[ix][ian], sl_in[ix+1][ian], sl_in[ix+1][ia], sl_in[ix][ia]))
            else:
                f_o = bm_jkt.faces.new((sl_out[ix][ian], sl_out[ix+1][ian], sl_out[ix+1][ia], sl_out[ix][ia]))
                f_i = bm_jkt.faces.new((sl_in[ix][ia], sl_in[ix+1][ia], sl_in[ix+1][ian], sl_in[ix][ian]))
            is_outer_strap = (ix >= 10 and ix <= 15) and (ia in (6,))
            f_o.material_index = 2 if is_outer_strap else 0
            f_o.smooth = True
            # Black inner lining on fitted wrist cuff so cuffs NEVER look like open purple tubes!
            f_i.material_index = 0 if is_rib_cuff else 1
            f_i.smooth = True
    for end_i, flip in ((0, True), (-1, False)):
        for ia in range(n_sl_a):
            ian = (ia + 1) % n_sl_a
            verts = (sl_out[end_i][ia], sl_out[end_i][ian], sl_in[end_i][ian], sl_in[end_i][ia])
            if (sgn > 0) == flip:
                verts = tuple(reversed(verts))
            f = bm_jkt.faces.new(verts)
            f.material_index = 0
            f.smooth = True

    # Silver rectangular buckle/slider on outer forearm sleeve strap near cuff!
    add_buckle(bm_jkt, Vector((sgn * 0.470, 0.026, 1.445)), Vector((0, 0, 1)), Vector((sgn, 0, 0)), width=0.020, height=0.016, bar_t=0.0028, depth=0.005, mat_idx=3)

    # PROUDLY VISIBLE flat outer-front tech-patch panel on upper/mid sleeve (sits cleanly 5 mm OUTSIDE sleeve surface so 100% legible in Front, 3/4 & Side!)
    # Note: In T-pose arm runs along ±X; the front-top surface (0, -0.58, +0.81) rotates cleanly to face outer-front in A-Pose & Idle!
    patch_c = Vector((sgn * 0.285, -0.024, 1.434))
    p_nrm = Vector((0.0, -0.60, 0.80)).normalized()
    p_u   = Vector((sgn, 0.0, 0.0))
    p_v   = p_nrm.cross(p_u).normalized()
    add_box_oriented(bm_jkt, patch_c, p_u, p_v, p_nrm, 0.098, 0.068, 0.0040, mat_idx=0)

# 6C. Asymmetric Dangling Black-and-Purple Webbing Strap + Silver Metal End-Tip on Char LEFT Inner Underarm/Hem (+X, viewer right!)
n_ds = 8
ds_rings = []
for i in range(n_ds):
    t = i / (n_ds - 1)
    p = Vector((0.156 + 0.008 * math.sin(t * 1.4), -0.032 - 0.006 * t, 1.132 - 0.165 * t))
    hw = 0.011
    ht = 0.0032
    ds_rings.append((
        bm_jkt.verts.new(p + Vector((-hw, -ht, 0))),
        bm_jkt.verts.new(p + Vector(( hw, -ht, 0))),
        bm_jkt.verts.new(p + Vector(( hw,  ht, 0))),
        bm_jkt.verts.new(p + Vector((-hw,  ht, 0))),
    ))
for i in range(n_ds - 1):
    r0, r1 = ds_rings[i], ds_rings[i+1]
    for j in range(4):
        jn = (j+1)%4
        f = bm_jkt.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
        f.material_index = 2 if (j in (1, 3)) else 0  # black webbing with purple edge piping!
        f.smooth = False
# Silver rectangular metal end-tip at bottom of dangling strap!
add_box_oriented(bm_jkt, Vector((0.164, -0.038, 0.962)), Vector((1,0,0)), Vector((0,0,1)), Vector((0,-1,0)), 0.025, 0.018, 0.007, mat_idx=3)

jacket_obj = finalize_mesh_obj("Outfit_Jacket_Unit7", bm_jkt, [mat_p3_jacket, mat_p3_lining, mat_p3_purple, mat_p3_silver])

# ==============================================================================
# STEP 7: EXPORT-SAFE PERMANENT UNDER-CLOTHING SKIN REMOVAL (NO UNAPPLIED MASK MODIFIERS!)
# ==============================================================================
print("Cleaning permanently covered interior Base_Body polygons (boots + under-bustier + under-belt)...")
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_mode(type="FACE")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")

removed_count = 0
for poly in body.data.polygons:
    c = poly.center
    # 1. Permanently enclosed inside boots (Z < 0.215)
    in_boots = (c.z < 0.215)
    # 2. Permanently enclosed strictly inside bustier torso (keep cleavage/upper bust slope > 1.245, bare arms |x| > 0.125, and bare midriff < 1.135 intact!)
    in_bustier = (1.140 < c.z < 1.245) and (abs(c.x) < 0.118)
    # 3. Permanently enclosed strictly inside waist belt (1.015 < z < 1.062)
    in_belt = (1.018 < c.z < 1.060) and (abs(c.x) < 0.135)
    if in_boots or in_bustier or in_belt:
        poly.select = True
        removed_count += 1

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="FACE")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.delete_loose()
bpy.ops.object.mode_set(mode="OBJECT")
print(f"Removed {removed_count} permanently covered Base_Body polygons cleanly (0 Mask modifiers).")

# ==============================================================================
# STEP 8: PRELIMINARY WEIGHT TRANSFER FOR GATE 3 A-POSE + T-POSE VERIFICATION
# ==============================================================================
def transfer_weights_from_body(target_obj, source_obj=body, max_influences=4):
    # Ensure all vertex groups from source exist on target
    for vg in source_obj.vertex_groups:
        if vg.name not in target_obj.vertex_groups:
            target_obj.vertex_groups.new(name=vg.name)
    bpy.ops.object.select_all(action="DESELECT")
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj
    dt = target_obj.modifiers.new("DT_Weights", "DATA_TRANSFER")
    dt.object = source_obj
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.modifier_apply(modifier=dt.name)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=max_influences)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

# Bind Hair_System strictly 100% to J_Bip_C_Head (ZERO arm bleed guaranteed!)
vg_head = hair_obj.vertex_groups.new(name="J_Bip_C_Head")
vg_head.add(list(range(len(hair_obj.data.vertices))), 1.0, "REPLACE")

# Transfer body weights cleanly to Bustier, Skirt, ArmStraps_R, Boots, Jacket
# Note: temporarily use un-culled BVH or existing body; for Boots transfer from Leg/Foot proximity!
for o in (bustier_obj, skirt_obj, armstraps_obj, jacket_obj):
    transfer_weights_from_body(o, body, max_influences=4)

# Boots: assign cleanly by side to J_Bip_L_Foot / J_Bip_R_Foot (rigid boot lower) blending to LowerLeg near cuff
vg_lf = boots_obj.vertex_groups.new(name="J_Bip_L_Foot")
vg_rf = boots_obj.vertex_groups.new(name="J_Bip_R_Foot")
vg_ll = boots_obj.vertex_groups.new(name="J_Bip_L_LowerLeg")
vg_rl = boots_obj.vertex_groups.new(name="J_Bip_R_LowerLeg")
for v in boots_obj.data.vertices:
    t_leg = max(0.0, min(1.0, (v.co.z - 0.145) / 0.085))
    if v.co.x >= 0:
        vg_lf.add([v.index], 1.0 - t_leg, "REPLACE")
        if t_leg > 0: vg_ll.add([v.index], t_leg, "REPLACE")
    else:
        vg_rf.add([v.index], 1.0 - t_leg, "REPLACE")
        if t_leg > 0: vg_rl.add([v.index], t_leg, "REPLACE")

# Clean Hair/Earrings on Bustier: assign earring verts (Z > 1.45) strictly to J_Bip_C_Head
vg_bh = bustier_obj.vertex_groups.get("J_Bip_C_Head") or bustier_obj.vertex_groups.new(name="J_Bip_C_Head")
for v in bustier_obj.data.vertices:
    if v.co.z > 1.455:
        for vg in bustier_obj.vertex_groups:
            vg.remove([v.index])
        vg_bh.add([v.index], 1.0, "REPLACE")

# ==============================================================================
# STEP 9: TOPOLOGY HEALTH & POLYCOUNT AUDIT + SAVE IMMUTABLE 02_modular_assets.blend
# ==============================================================================
all_char_objs = [body, head, iris, cornea, brows, mouth, hair_obj, bustier_obj, skirt_obj, armstraps_obj, boots_obj, jacket_obj]
total_off_tris = 0
total_on_tris = 0
print("\n=== PHASE 3 TOPOLOGY CENSUS ===")
for o in all_char_objs:
    tris = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
    quads = sum(1 for p in o.data.polygons if len(p.vertices) == 4)
    min_z = min(v.co.z for v in o.data.vertices)
    max_z = max(v.co.z for v in o.data.vertices)
    if o != jacket_obj:
        total_off_tris += tris
    if o != armstraps_obj:
        total_on_tris += tris
    print(f"  {o.name:26s} verts={len(o.data.vertices):5d} polys={len(o.data.polygons):5d} quads={quads:5d} tris={tris:5d} Z=[{min_z:.4f},{max_z:.4f}]")

global_min_z = min(min(v.co.z for v in o.data.vertices) for o in all_char_objs)
global_max_z = max(max(v.co.z for v in o.data.vertices) for o in all_char_objs if o != hair_obj)
print(f"TOTAL TRIS Jacket-OFF = {total_off_tris} (target 30k-52k) | Jacket-ON = {total_on_tris} (target <=68k)")
print(f"GROUNDING min_z = {global_min_z:.5f}m | Crown (excl ahoge) = {global_max_z:.4f}m")
assert abs(global_min_z) < 0.001, f"Boot grounding FAILED: min_z={global_min_z}"

# Ensure default saved state is T-Pose Rest, Jacket-ON = visible, ArmStraps_R = hidden (clean toggle contract!)
armstraps_obj.hide_viewport = True
armstraps_obj.hide_render = True
jacket_obj.hide_viewport = False
jacket_obj.hide_render = False

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved immutable milestone: {OUT_BLEND}")

# ==============================================================================
# STEP 10: GATE 3 VISUAL QA RENDERS (8-Angle Jacket-ON & Jacket-OFF + Wireframe Close-Up!)
# ==============================================================================
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 768
scene.render.resolution_y = 1024
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = 0.0

world = bpy.data.worlds.new("StudioG3")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.91, 0.91, 0.94, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

def add_light(name, energy, loc, rot, col=(1,1,1), sz=1.8):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy; ld.color = col; ld.size = sz
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc; lo.rotation_euler = rot

add_light("G3_Key",  95.0, (1.8, -2.5, 2.3), (math.radians(62), 0, math.radians(34)), (1.0, 0.97, 0.94))
add_light("G3_Fill", 45.0, (-2.2, -1.8, 1.4), (math.radians(78), 0, math.radians(-48)), (0.88, 0.93, 1.0), 2.4)
add_light("G3_Rim",  85.0, (0.0, 2.4, 2.1), (math.radians(115), 0, 0), (0.95, 0.90, 1.0), 1.6)

cam_d = bpy.data.cameras.new("G3Cam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = 1.92
cam = bpy.data.objects.new("G3Cam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam

# Activate Ref_APose for Gate 3 comparisons!
act_apose = bpy.data.actions["Ref_APose"]
arm.animation_data_create()
arm.animation_data.action = act_apose
arm.animation_data.action_slot = act_apose.slots[0]
scene.frame_set(1)
bpy.context.view_layer.update()

def shoot(fname, loc, rot, scale=1.92):
    cam_d.ortho_scale = scale
    cam.location = loc
    cam.rotation_euler = rot
    scene.render.filepath = str(TMP_G3 / fname)
    bpy.ops.render.render(write_still=True)

# Mode A: Jacket_ON (Jacket visible, ArmStraps_R HIDDEN!)
jacket_obj.hide_render = False
armstraps_obj.hide_render = True
shoot("on_front.png", (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92)
shoot("on_3q.png",    (-1.8, -2.4, 0.88), (math.radians(90), 0, math.radians(-36)), 1.92)
shoot("on_side.png",  (-3.0, 0.0, 0.88), (math.radians(90), 0, math.radians(-90)), 1.92)
shoot("on_back.png",  (0.0, 3.0, 0.88), (math.radians(90), 0, math.radians(180)), 1.92)

# Mode B: Jacket_OFF (Jacket HIDDEN, ArmStraps_R VISIBLE!)
jacket_obj.hide_render = True
armstraps_obj.hide_render = False
shoot("off_front.png", (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92)
shoot("off_back.png",  (0.0, 3.0, 0.88), (math.radians(90), 0, math.radians(180)), 1.92)
shoot("closeup_upper.png", (0.0, -2.0, 1.38), (math.radians(90), 0, 0), 0.72)

# Close-up Wireframe proof on Jacket-ON upper body/hair/bustier
jacket_obj.hide_render = False
armstraps_obj.hide_render = True
wire_m = get_or_make_mat("G3_Wire", (0.08, 0.05, 0.16), rough=0.9)
wires = []
for src_o in (hair_obj, bustier_obj, skirt_obj, jacket_obj, boots_obj):
    w = src_o.copy(); w.data = src_o.data.copy()
    scene.collection.objects.link(w)
    mod = w.modifiers.new("W", "WIREFRAME")
    mod.thickness = 0.0008; mod.use_replace = True
    w.data.materials.clear(); w.data.materials.append(wire_m)
    wires.append(w)
shoot("wire_upper.png", (-0.9, -2.0, 1.32), (math.radians(90), 0, math.radians(-24)), 0.92)
for w in wires:
    bpy.data.objects.remove(w, do_unlink=True)

print("Gate 3 renders complete.")
