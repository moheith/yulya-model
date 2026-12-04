"""Phase 5A: Add 106 Secondary Physics Bones, configure VRM 1.0 SpringBones + Anatomical Colliders,
execute precision weight painting (0.0 arm weight on hair, smooth elbow/jacket sleeve weights,
max 4 bone weights/vert 100% normalized), and save blender/04a_rigged.blend."""
import math
import uuid
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
IN_BLEND = ROOT / "blender" / "03_lookdev.blend"
OUT_BLEND = ROOT / "blender" / "04a_rigged.blend"

bpy.ops.wm.open_mainfile(filepath=str(IN_BLEND))

arm       = bpy.data.objects["Armature"]
body      = bpy.data.objects["Base_Body"]
head      = bpy.data.objects["Base_Head"]
iris      = bpy.data.objects["Base_Eyes_Iris"]
cornea    = bpy.data.objects["Base_Eyes_Cornea"]
brows     = bpy.data.objects["Base_Eyebrows"]
mouth     = bpy.data.objects["Base_MouthInterior"]
hair      = bpy.data.objects["Hair_System"]
bustier   = bpy.data.objects["Outfit_Bustier_Choker"]
skirt     = bpy.data.objects["Outfit_Skirt_Belt_Straps"]
armstraps = bpy.data.objects["Outfit_ArmStraps_R"]
boots     = bpy.data.objects["Outfit_Boots"]
jacket    = bpy.data.objects["Outfit_Jacket_Unit7"]

# Ensure Rest T-Pose before editing bones
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.context.view_layer.update()

# ==============================================================================
# 1. ADD 106 SECONDARY PHYSICS BONES TO ARMATURE
# ==============================================================================
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.data.edit_bones

def add_chain(prefix, parent_name, pts):
    """Create connected bone chain from list of N+1 3D points (returns list of N bone names)."""
    parent = eb[parent_name]
    names = []
    for i in range(len(pts) - 1):
        bname = f"{prefix}_{i+1:02d}"
        b = eb.new(bname)
        b.head = Vector(pts[i])
        b.tail = Vector(pts[i+1])
        b.parent = parent
        b.use_connect = (i > 0)
        parent = b
        names.append(bname)
    return names

def interp_pts(ctrl, n_bones):
    out = []
    segs = len(ctrl) - 1
    for i in range(n_bones + 1):
        u = i / n_bones * segs
        idx = min(segs - 1, int(u))
        t = u - idx
        out.append(Vector(ctrl[idx]).lerp(Vector(ctrl[idx+1]), t))
    return out

spring_chains = []  # (spring_name, bone_names, stiffness, drag, gravity_power, hit_radius, collider_group_names)

# A. Hair Physics Chains (66 bones total, all parented to J_Bip_C_Head!)
for side, sgn in (("L", 1.0), ("R", -1.0)):
    root = (sgn * 0.115, 0.045, 1.655)
    c_out = add_chain(f"TwinTail_{side}_Out", "J_Bip_C_Head", interp_pts([
        root, (sgn*0.25, 0.11, 1.56), (sgn*0.36, 0.145, 1.35), (sgn*0.46, 0.145, 1.15), (sgn*0.36, 0.11, 0.89)
    ], 8))
    c_mid = add_chain(f"TwinTail_{side}_Mid", "J_Bip_C_Head", interp_pts([
        root, (sgn*0.23, 0.135, 1.52), (sgn*0.32, 0.165, 1.31), (sgn*0.41, 0.155, 1.08), (sgn*0.28, 0.125, 0.85)
    ], 8))
    c_in  = add_chain(f"TwinTail_{side}_In", "J_Bip_C_Head", interp_pts([
        root, (sgn*0.20, 0.145, 1.49), (sgn*0.28, 0.175, 1.28), (sgn*0.34, 0.165, 1.04), (sgn*0.23, 0.125, 0.85)
    ], 8))
    for nm, ch in ((f"Hair_TwinTail_{side}_Out", c_out), (f"Hair_TwinTail_{side}_Mid", c_mid), (f"Hair_TwinTail_{side}_In", c_in)):
        spring_chains.append((nm, ch, 0.42, 0.45, 0.18, 0.028, ["Head", "Neck", "UpperChest", "Chest", "Spine", "Arm_L", "Arm_R"]))

# Front Bangs (3 chains × 3 bones = 9 bones)
for nm, x_off in (("Bang_C", 0.0), ("Bang_L", 0.045), ("Bang_R", -0.045)):
    ch = add_chain(nm, "J_Bip_C_Head", interp_pts([(x_off*0.6, -0.075, 1.66), (x_off, -0.102, 1.59), (x_off*0.9, -0.098, 1.53)], 3))
    spring_chains.append((f"Hair_{nm}", ch, 1.40, 0.60, 0.05, 0.012, ["Head"]))

# Cheek Side Locks (2 chains × 3 bones = 6 bones)
for side, sgn in (("L", 1.0), ("R", -1.0)):
    ch = add_chain(f"SideLock_{side}", "J_Bip_C_Head", interp_pts([(sgn*0.095, -0.02, 1.61), (sgn*0.102, -0.045, 1.49), (sgn*0.068, -0.046, 1.35)], 3))
    spring_chains.append((f"Hair_SideLock_{side}", ch, 0.85, 0.50, 0.10, 0.014, ["Head", "Neck", "UpperChest"]))

# Ahoge (3 bones)
ch_ahoge = add_chain("Ahoge", "J_Bip_C_Head", interp_pts([(0.0, 0.018, 1.700), (0.005, 0.010, 1.770), (0.065, 0.006, 1.795), (0.076, 0.005, 1.745)], 3))
spring_chains.append(("Hair_Ahoge", ch_ahoge, 0.75, 0.35, 0.04, 0.010, ["Head"]))

# B. Outfit & Accessories Physics Chains (40 bones total!)
# 8 Radial Skirt chains × 3 bones = 24 bones (parented to J_Bip_C_Hips!)
skirt_dirs = [
    ("F",  -90), ("FL", -45), ("L",   0), ("BL",  45),
    ("B",   90), ("BR", 135), ("R", 180), ("FR", -135),
]
for tag, deg in skirt_dirs:
    a = math.radians(deg)
    p0 = (0.115 * math.cos(a), -0.020 + 0.092 * math.sin(a), 1.035)
    p1 = (0.168 * math.cos(a), -0.010 + 0.138 * math.sin(a), 0.895)
    p2 = (0.215 * math.cos(a),  0.000 + 0.178 * math.sin(a), 0.745)
    ch = add_chain(f"Skirt_{tag}", "J_Bip_C_Hips", interp_pts([p0, p1, p2], 3))
    spring_chains.append((f"Skirt_{tag}", ch, 0.68, 0.50, 0.25, 0.022, ["Hips", "Leg_L", "Leg_R"]))

# Draped Hip Chains (2 sides × 3 bones = 6 bones, parented to J_Bip_C_Hips)
for side, sgn in (("L", 1.0), ("R", -1.0)):
    ch = add_chain(f"HipChain_{side}", "J_Bip_C_Hips", interp_pts([
        (sgn*0.14, -0.08, 1.00), (sgn*0.21, -0.02, 0.90), (sgn*0.16, 0.06, 0.96)
    ], 3))
    spring_chains.append((f"HipChain_{side}", ch, 0.95, 0.55, 0.20, 0.014, ["Hips"]))

# Choker Diamond Pendant (2 bones, parented to J_Bip_C_Neck)
ch_chk = add_chain("ChokerGem", "J_Bip_C_Neck", [(0.0, -0.032, 1.415), (0.0, -0.034, 1.392), (0.0, -0.035, 1.370)])
spring_chains.append(("ChokerGem", ch_chk, 1.20, 0.55, 0.25, 0.008, ["Neck", "UpperChest"]))

# Earrings (2 bones, parented to J_Bip_C_Head)
for side, sgn in (("L", 1.0), ("R", -1.0)):
    ch_e = add_chain(f"Earring_{side}", "J_Bip_C_Head", [(sgn*0.095, 0.012, 1.498), (sgn*0.095, 0.012, 1.462)])
    spring_chains.append((f"Earring_{side}", ch_e, 0.95, 0.45, 0.35, 0.008, ["Head"]))

# Asymmetric Dangling Left-Jacket Webbing Strap (3 bones, parented to J_Bip_C_Spine!)
ch_jstrap = add_chain("JacketStrap_L", "J_Bip_C_Spine", interp_pts([(0.156, -0.032, 1.132), (0.162, -0.036, 1.045), (0.164, -0.038, 0.955)], 3))
spring_chains.append(("JacketStrap_L", ch_jstrap, 0.52, 0.40, 0.42, 0.012, ["Hips", "Leg_L"]))

# Subtle Jacket Hem Follow Bones (3 bones, parented to J_Bip_C_Spine)
for tag, px, py in (("L", 0.145, 0.01), ("C", 0.0, 0.11), ("R", -0.145, 0.01)):
    add_chain(f"JacketHem_{tag}", "J_Bip_C_Spine", [(px, py, 1.18), (px, py, 1.12)])

bpy.ops.object.mode_set(mode="OBJECT")
print(f"Total Armature bones after Phase 5A: {len(arm.data.bones)} (added 106 secondary physics bones!)")

# ==============================================================================
# 2. CONFIGURE ANATOMICAL VRM 1.0 SPRINGBONE COLLIDERS & SPRINGS!
# ==============================================================================
ext = arm.data.vrm_addon_extension
ext.spec_version = "1.0"
sb = ext.spring_bone1
while len(sb.springs) > 0: sb.springs.remove(0)
while len(sb.collider_groups) > 0: sb.collider_groups.remove(0)
while len(sb.colliders) > 0: sb.colliders.remove(0)

# Clean helper to add VRM 1.0 Sphere/Capsule Collider anchored to bone
def add_vrm_collider(group_name, bone_name, offset, radius, tail=None):
    c = sb.colliders.add()
    c.uuid = uuid.uuid4().hex
    c.node.bone_name = bone_name
    c.reset_bpy_object(bpy.context, arm)
    if tail is not None:
        c.shape_type = c.SHAPE_TYPE_CAPSULE.identifier
        c.shape.capsule.offset = offset
        c.shape.capsule.tail = tail
        c.shape.capsule.radius = radius
    else:
        c.shape_type = c.SHAPE_TYPE_SPHERE.identifier
        c.shape.sphere.offset = offset
        c.shape.sphere.radius = radius
    if c.bpy_object:
        c.bpy_object.hide_viewport = True
        c.bpy_object.hide_render = True
    return c

cg_map = {}
def make_cg(name, specs):
    cg_uuid = uuid.uuid4().hex
    cg = sb.collider_groups.add()
    cg.uuid = cg_uuid
    cg.vrm_name = name
    for bone_name, offset, radius, tail in specs:
        c = add_vrm_collider(name, bone_name, offset, radius, tail)
        c_uuid = c.uuid
        ref = cg.colliders.add()
        ref.collider_uuid = c_uuid
    cg_map[name] = cg_uuid

make_cg("Head",       [("J_Bip_C_Head",       (0.0, 0.01, 0.07),  0.105, None)])
make_cg("Neck",       [("J_Bip_C_Neck",       (0.0, 0.0, 0.03),   0.055, None)])
make_cg("UpperChest", [("J_Bip_C_UpperChest", (0.0, -0.02, 0.04), 0.135, None)])
make_cg("Chest",      [("J_Bip_C_Chest",      (0.0, -0.01, 0.05), 0.125, None)])
make_cg("Spine",      [("J_Bip_C_Spine",      (0.0, 0.0, 0.05),   0.110, None)])
make_cg("Hips",       [("J_Bip_C_Hips",       (0.0, 0.01, -0.02), 0.135, None)])
make_cg("Arm_L",      [
    ("J_Bip_L_UpperArm", (0.0, 0.0, 0.0), 0.072, (0.20, 0.0, 0.0)),
    ("J_Bip_L_LowerArm", (0.0, 0.0, 0.0), 0.068, (0.20, 0.0, 0.0)),
])
make_cg("Arm_R",      [
    ("J_Bip_R_UpperArm", (0.0, 0.0, 0.0), 0.072, (-0.20, 0.0, 0.0)),
    ("J_Bip_R_LowerArm", (0.0, 0.0, 0.0), 0.068, (-0.20, 0.0, 0.0)),
])
make_cg("Leg_L",      [("J_Bip_L_UpperLeg",   (0.0, 0.0, 0.0),    0.088, (0.0, 0.0, -0.34))])
make_cg("Leg_R",      [("J_Bip_R_UpperLeg",   (0.0, 0.0, 0.0),    0.088, (0.0, 0.0, -0.34))])

# Wire all 22 SpringBone chains!
for sp_name, bnames, stiff, drag, grav, hrad, cgs in spring_chains:
    sp = sb.springs.add()
    sp.vrm_name = sp_name
    for idx_b, bn in enumerate(bnames):
        j = sp.joints.add()
        j.node.bone_name = bn
        # Slight root-to-tip stiffness taper for silky natural wave motion
        t = idx_b / max(1, len(bnames) - 1)
        j.stiffness = stiff * (1.0 - 0.35 * t)
        j.drag_force = drag
        j.gravity_power = grav
        j.gravity_dir = (0.0, 0.0, -1.0)
        j.hit_radius = hrad
    for cg_name in cgs:
        if cg_name in cg_map:
            ref = sp.collider_groups.add()
            ref.collider_group_uuid = cg_map[cg_name]

print(f"Configured {len(sb.colliders)} VRM 1.0 Colliders in {len(sb.collider_groups)} groups, and {len(sb.springs)} SpringBone chains!")

# ==============================================================================
# 3. PRECISION WEIGHT PAINTING + HARD GPU SKINNING INVARIANTS (MAX 4, 100% NORMALIZED, 0.0 ARM ON HAIR!)
# ==============================================================================
def pt_seg_dist(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length

def get_bone_segs(bone_names):
    return [(bn, arm.data.bones[bn].head_local.copy(), arm.data.bones[bn].tail_local.copy()) for bn in bone_names]

def assign_distance_weights(obj, vert_indices, bone_names, sigma=0.075, anchor_bone=None, anchor_fn=None):
    segs = get_bone_segs(bone_names)
    vgs = {bn: (obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn)) for bn in bone_names}
    vg_anc = (obj.vertex_groups.get(anchor_bone) or obj.vertex_groups.new(name=anchor_bone)) if anchor_bone else None
    for vi in vert_indices:
        co = obj.data.vertices[vi].co
        scores = []
        for bn, a, b in segs:
            d = pt_seg_dist(co, a, b)
            w = math.exp(-0.5 * (d / sigma) ** 2)
            scores.append((w, bn))
        scores.sort(key=lambda x: -x[0])
        top = scores[:3] if anchor_bone else scores[:4]
        tot = sum(w for w, _ in top)
        if tot < 1e-8:
            top = [(1.0, segs[0][0])]
            tot = 1.0
        anc_w = anchor_fn(co) if (anchor_bone and anchor_fn) else 0.0
        anc_w = max(0.0, min(1.0, anc_w))
        if anc_w > 0.0:
            vg_anc.add([vi], anc_w, "REPLACE")
        rem = 1.0 - anc_w
        if rem > 1e-5:
            for w, bn in top:
                vgs[bn].add([vi], rem * (w / tot), "REPLACE")

# --- 3A. HAIR_SYSTEM: 100% Head/Hair Physics Bones ONLY — GUARANTEED 0.0 ARM WEIGHT BLEED! ---
hair.vertex_groups.clear()
vg_h_head = hair.vertex_groups.new(name="J_Bip_C_Head")
tt_l_bones = [f"TwinTail_L_{s}_{i:02d}" for s in ("Out", "Mid", "In") for i in range(1, 9)]
tt_r_bones = [f"TwinTail_R_{s}_{i:02d}" for s in ("Out", "Mid", "In") for i in range(1, 9)]
bang_bones = [f"Bang_{s}_{i:02d}" for s in ("C", "L", "R") for i in range(1, 4)]
side_l_bones = [f"SideLock_L_{i:02d}" for i in range(1, 4)]
side_r_bones = [f"SideLock_R_{i:02d}" for i in range(1, 4)]
ahoge_bones = [f"Ahoge_{i:02d}" for i in range(1, 4)]

# Hair Cuff vertices (material_index == 1 -> Mat_Outfit) stay 100% rigid on J_Bip_C_Head!
cuff_verts = {vi for p in hair.data.polygons if p.material_index == 1 for vi in p.vertices}
tt_l_vs, tt_r_vs, ahoge_vs, bang_vs, side_l_vs, side_r_vs, rigid_vs = [], [], [], [], [], [], []
for v in hair.data.vertices:
    co = v.co
    if v.index in cuff_verts:
        rigid_vs.append(v.index)
    elif co.z > 1.712 and abs(co.x) < 0.12:
        ahoge_vs.append(v.index)
    elif co.x > 0.125 and co.y > 0.020:
        tt_l_vs.append(v.index)
    elif co.x < -0.125 and co.y > 0.020:
        tt_r_vs.append(v.index)
    elif co.y < -0.055 and co.z < 1.645 and abs(co.x) < 0.088:
        bang_vs.append(v.index)
    elif co.x > 0.055 and co.y < 0.015 and co.z < 1.590:
        side_l_vs.append(v.index)
    elif co.x < -0.055 and co.y < 0.015 and co.z < 1.590:
        side_r_vs.append(v.index)
    else:
        rigid_vs.append(v.index)

vg_h_head.add(rigid_vs, 1.0, "REPLACE")
assign_distance_weights(hair, tt_l_vs, tt_l_bones, sigma=0.085, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (0.175 - c.x) / 0.055)))
assign_distance_weights(hair, tt_r_vs, tt_r_bones, sigma=0.085, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.x + 0.175) / 0.055)))
assign_distance_weights(hair, ahoge_vs, ahoge_bones, sigma=0.045, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (1.732 - c.z) / 0.025)))
assign_distance_weights(hair, bang_vs, bang_bones, sigma=0.045, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 1.575) / 0.065)))
assign_distance_weights(hair, side_l_vs, side_l_bones, sigma=0.050, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 1.515) / 0.075)))
assign_distance_weights(hair, side_r_vs, side_r_bones, sigma=0.050, anchor_bone="J_Bip_C_Head",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 1.515) / 0.075)))

# --- 3B. OUTFIT_SKIRT_BELT_STRAPS: Skirt radial SpringBones + HipChain SpringBones + Rigid ThighGarter_R ---
skirt.vertex_groups.clear()
sk_bones = [f"Skirt_{tag}_{i:02d}" for tag, _ in skirt_dirs for i in range(1, 4)]
hc_l_bones = [f"HipChain_L_{i:02d}" for i in range(1, 4)]
hc_r_bones = [f"HipChain_R_{i:02d}" for i in range(1, 4)]
vg_sk_hips = skirt.vertex_groups.new(name="J_Bip_C_Hips")
vg_sk_rleg = skirt.vertex_groups.new(name="J_Bip_R_UpperLeg")

# Separate ThighGarter_R (Z < 0.735 and X < -0.005), HipChains (Mat_Gems_Metal & Z < 1.005), Belt (Z >= 1.005), and Skirt pleats!
mat_gem_slot_sk = [i for i, m in enumerate(skirt.data.materials) if m and m.name == "Mat_Gems_Metal"]
gem_verts_sk = {vi for p in skirt.data.polygons if p.material_index in mat_gem_slot_sk for vi in p.vertices}

garter_vs, belt_vs, hc_l_vs, hc_r_vs, pleat_vs = [], [], [], [], []
for v in skirt.data.vertices:
    co = v.co
    if co.z < 0.735 and co.x < 0.0:
        garter_vs.append(v.index)
    elif co.z >= 1.012:
        belt_vs.append(v.index)
    elif v.index in gem_verts_sk and co.z < 1.012 and co.z > 0.74:
        (hc_l_vs if co.x >= 0 else hc_r_vs).append(v.index)
    else:
        pleat_vs.append(v.index)

vg_sk_rleg.add(garter_vs, 1.0, "REPLACE")
vg_sk_hips.add(belt_vs, 1.0, "REPLACE")
assign_distance_weights(skirt, pleat_vs, sk_bones, sigma=0.095, anchor_bone="J_Bip_C_Hips",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 0.995) / 0.045)))
assign_distance_weights(skirt, hc_l_vs, hc_l_bones, sigma=0.065, anchor_bone="J_Bip_C_Hips",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 0.995) / 0.035)))
assign_distance_weights(skirt, hc_r_vs, hc_r_bones, sigma=0.065, anchor_bone="J_Bip_C_Hips",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 0.995) / 0.035)))

# --- 3C. OUTFIT_JACKET_UNIT7: Smooth Continuous Body-Synced Weights Across Armhole Bridge (ZERO Sleeve Detachment or Lapel V-Spikes!) ---
jacket.vertex_groups.clear()
for vg in body.vertex_groups:
    jacket.vertex_groups.new(name=vg.name)
bpy.ops.object.select_all(action="DESELECT")
jacket.select_set(True)
bpy.context.view_layer.objects.active = jacket
dt_j = jacket.modifiers.new("DT_Jacket", "DATA_TRANSFER")
dt_j.object = body
dt_j.use_vert_data = True
dt_j.data_types_verts = {"VGROUP_WEIGHTS"}
dt_j.vert_mapping = "POLYINTERP_NEAREST"
bpy.ops.object.modifier_apply(modifier=dt_j.name)

j_strap_bones = [f"JacketStrap_L_{i:02d}" for i in range(1, 4)]
j_torso_bones = ["J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest"]

jstrap_vs, j_t_vs, j_bridge_vs = [], [], []
for v in jacket.data.vertices:
    co = v.co
    if 0.125 < co.x < 0.205 and co.z < 1.135 and co.y < 0.015:
        jstrap_vs.append(v.index)
    elif abs(co.x) < 0.148 or co.z < 1.245:
        # Bodice & lapels strictly follow torso (NEVER pulled up into V-spikes by raised arms!)
        j_t_vs.append(v.index)
    elif abs(co.x) < 0.215:
        # Smooth continuous raglan bridge zone: blend 50% torso / 50% body-transferred shoulder+arm weights!
        j_bridge_vs.append(v.index)

for vi in jstrap_vs + j_t_vs:
    for vg in jacket.vertex_groups:
        vg.remove([vi])

assign_distance_weights(jacket, jstrap_vs, j_strap_bones, sigma=0.055, anchor_bone="J_Bip_C_Spine",
                        anchor_fn=lambda c: max(0.0, min(1.0, (c.z - 1.105) / 0.032)))
assign_distance_weights(jacket, j_t_vs, j_torso_bones, sigma=0.11)

# Smoothly blend bridge vertices (0.148 -> 0.215) between UpperChest and transferred arm weights so sleeves NEVER detach!
vg_uc = jacket.vertex_groups.get("J_Bip_C_UpperChest") or jacket.vertex_groups.new(name="J_Bip_C_UpperChest")
for vi in j_bridge_vs:
    ax = abs(jacket.data.vertices[vi].co.x)
    t_arm = max(0.0, min(1.0, (ax - 0.148) / (0.215 - 0.148)))
    # Smoothstep for silky crease-free armhole!
    t_arm = t_arm * t_arm * (3.0 - 2.0 * t_arm)
    for g in list(jacket.data.vertices[vi].groups):
        vg = jacket.vertex_groups[g.group]
        if vg.name != "J_Bip_C_UpperChest":
            vg.add([vi], g.weight * t_arm, "REPLACE")
    vg_uc.add([vi], 1.0 - t_arm, "ADD")

# --- 3C2. OUTFIT_BOOTS: Connected-Component Island Side-Locking (GUARANTEED 0 cross-foot stretched edges!) ---
boots.vertex_groups.clear()
vg_blf = boots.vertex_groups.new(name="J_Bip_L_Foot")
vg_brf = boots.vertex_groups.new(name="J_Bip_R_Foot")
vg_bll = boots.vertex_groups.new(name="J_Bip_L_LowerLeg")
vg_brl = boots.vertex_groups.new(name="J_Bip_R_LowerLeg")
adj_b = {v.index: [] for v in boots.data.vertices}
for e in boots.data.edges:
    adj_b[e.vertices[0]].append(e.vertices[1])
    adj_b[e.vertices[1]].append(e.vertices[0])
seen_b = set()
for v in boots.data.vertices:
    if v.index in seen_b:
        continue
    comp, stack = [], [v.index]
    seen_b.add(v.index)
    while stack:
        cur = stack.pop()
        comp.append(cur)
        for nb in adj_b[cur]:
            if nb not in seen_b:
                seen_b.add(nb)
                stack.append(nb)
    mean_x = sum(boots.data.vertices[vi].co.x for vi in comp) / len(comp)
    is_left = (mean_x >= 0.0)
    for vi in comp:
        z = boots.data.vertices[vi].co.z
        t_leg = max(0.0, min(1.0, (z - 0.150) / 0.085))
        if is_left:
            vg_blf.add([vi], 1.0 - t_leg, "REPLACE")
            if t_leg > 0: vg_bll.add([vi], t_leg, "REPLACE")
        else:
            vg_brf.add([vi], 1.0 - t_leg, "REPLACE")
            if t_leg > 0: vg_brl.add([vi], t_leg, "REPLACE")

# --- 3D. OUTFIT_ARMSTRAPS_R: Exact Body-Synced DATA_TRANSFER Weights (ZERO Arm Collapse at 170° Overhead!) ---
armstraps.vertex_groups.clear()
for vg in body.vertex_groups:
    armstraps.vertex_groups.new(name=vg.name)
was_h_as = armstraps.hide_viewport
armstraps.hide_viewport = False
bpy.ops.object.select_all(action="DESELECT")
armstraps.select_set(True)
bpy.context.view_layer.objects.active = armstraps
dt_as = armstraps.modifiers.new("DT_ArmStraps", "DATA_TRANSFER")
dt_as.object = body
dt_as.use_vert_data = True
dt_as.data_types_verts = {"VGROUP_WEIGHTS"}
dt_as.vert_mapping = "POLYINTERP_NEAREST"
bpy.ops.object.modifier_apply(modifier=dt_as.name)
armstraps.hide_viewport = was_h_as

# --- 3E. OUTFIT_BUSTIER_CHOKER: Earrings -> Earring_L/R, Choker Diamond -> ChokerGem, Choker -> Neck, Bustier -> Torso! ---
vg_el = bustier.vertex_groups.get("Earring_L_01") or bustier.vertex_groups.new(name="Earring_L_01")
vg_er = bustier.vertex_groups.get("Earring_R_01") or bustier.vertex_groups.new(name="Earring_R_01")
vg_cg1 = bustier.vertex_groups.get("ChokerGem_01") or bustier.vertex_groups.new(name="ChokerGem_01")
vg_cg2 = bustier.vertex_groups.get("ChokerGem_02") or bustier.vertex_groups.new(name="ChokerGem_02")
vg_nk = bustier.vertex_groups.get("J_Bip_C_Neck") or bustier.vertex_groups.new(name="J_Bip_C_Neck")
for v in bustier.data.vertices:
    co = v.co
    if co.z > 1.455:
        for vg in bustier.vertex_groups: vg.remove([v.index])
        (vg_el if co.x >= 0 else vg_er).add([v.index], 1.0, "REPLACE")
    elif abs(co.x) < 0.022 and co.y < -0.022 and 1.370 < co.z < 1.412:
        for vg in bustier.vertex_groups: vg.remove([v.index])
        t_g = max(0.0, min(1.0, (1.410 - co.z) / 0.036))
        vg_cg1.add([v.index], 1.0 - t_g * 0.6, "REPLACE")
        if t_g > 0.1: vg_cg2.add([v.index], t_g * 0.6, "REPLACE")
    elif co.z > 1.410:
        for vg in bustier.vertex_groups: vg.remove([v.index])
        vg_nk.add([v.index], 1.0, "REPLACE")

# ==============================================================================
# 4. ENFORCE HARD GPU SKINNING INVARIANTS ACROSS ALL 12 CHARACTER MESHES!
# ==============================================================================
char_objs = [body, head, iris, cornea, brows, mouth, hair, bustier, skirt, armstraps, boots, jacket]
arm_bone_names = {b.name for b in arm.data.bones if any(k in b.name for k in ("Shoulder", "UpperArm", "LowerArm", "Hand", "Finger", "Thumb", "Index", "Middle", "Ring", "Little"))}

print("\n=== HARD GPU SKINNING AUDIT ===")
for o in char_objs:
    was_hidden = o.hide_viewport
    o.hide_viewport = False
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    o.hide_viewport = was_hidden

    # Verify EVERY vertex has 1..4 weights summing to 1.0 ± 1e-4
    max_inf = 0
    min_sum, max_sum = 99.0, 0.0
    unweighted = 0
    for v in o.data.vertices:
        ws = [g.weight for g in v.groups if g.weight > 1e-6]
        if not ws:
            unweighted += 1
            # Fallback bind unweighted vertex to nearest humanoid bone (Hips or Head)
            fb = "J_Bip_C_Head" if v.co.z > 1.44 else "J_Bip_C_Hips"
            vg_fb = o.vertex_groups.get(fb) or o.vertex_groups.new(name=fb)
            vg_fb.add([v.index], 1.0, "REPLACE")
            ws = [1.0]
        max_inf = max(max_inf, len(ws))
        s = sum(ws)
        min_sum = min(min_sum, s); max_sum = max(max_sum, s)
    assert max_inf <= 4, f"{o.name} exceeded 4 influences: {max_inf}"
    assert abs(min_sum - 1.0) < 1e-3 and abs(max_sum - 1.0) < 1e-3, f"{o.name} unnormalized: [{min_sum}, {max_sum}]"
    print(f"  {o.name:26s} max_inf={max_inf} sum=[{min_sum:.4f},{max_sum:.4f}] fixed_unweighted={unweighted}")

# HARD CHECK: max(arm_weights on Hair_System) == 0.0!
max_arm_on_hair = 0.0
for v in hair.data.vertices:
    for g in v.groups:
        if hair.vertex_groups[g.group].name in arm_bone_names:
            max_arm_on_hair = max(max_arm_on_hair, g.weight)
print(f"HARD CHECK: max(arm_weights on Hair_System) = {max_arm_on_hair:.6f} (MUST BE 0.000000)")
assert max_arm_on_hair == 0.0, f"Arm weight bleed detected on Hair_System: {max_arm_on_hair}"

# Confirm custom split normals STILL intact on Base_Head!
assert head.data.has_custom_normals, "Custom split normals lost on Base_Head!"

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved {OUT_BLEND} cleanly.")
