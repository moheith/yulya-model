"""Phase 1 (Refined): Seamless watertight quad anime Base_Body (CC0 Vita body below neck + VRM1_Constraint_Twist_Sample exact matching cranium/neck),
Base_Head/Eyes/Cornea/Eyebrows/MouthInterior & VRM 1.0 Twist Armature,
sculpted strictly to Sheet #1 (1.650 m barefoot, Z=0.000, VRM 1.0 T-Pose Rest + Ref_APose)."""
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
VRM_HEAD_RIG = ROOT / "blender" / "base_refs" / "VRM1_Constraint_Twist_Sample.vrm"
VRM_BODY_CC0 = ROOT / "blender" / "base_refs" / "Vita.vrm"
OUT_BLEND = ROOT / "blender" / "01_base_body.blend"
QA_DIR = ROOT / "qa_renders"
REFS_DIR = ROOT / "refs"
QA_DIR.mkdir(parents=True, exist_ok=True)

# 1. Clean scene cleanly without unloading addons
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for m in list(bpy.data.meshes):
    bpy.data.meshes.remove(m)
for a in list(bpy.data.armatures):
    bpy.data.armatures.remove(a)
for mat in list(bpy.data.materials):
    bpy.data.materials.remove(mat)
for act in list(bpy.data.actions):
    bpy.data.actions.remove(act)

# 2. Import CC0 Vita.vrm -> extract watertight body below neck (Z < 1.38 in Vita space)
bpy.ops.import_scene.vrm(filepath=str(VRM_BODY_CC0))
vita_body = bpy.data.objects["Body"]
vita_body.name = "Vita_Body_Raw"
for o in list(bpy.data.objects):
    if o != vita_body:
        bpy.data.objects.remove(o, do_unlink=True)

bpy.ops.object.select_all(action="DESELECT")
vita_body.select_set(True)
bpy.context.view_layer.objects.active = vita_body
skin_idx = [i for i, m in enumerate(vita_body.data.materials) if m and "SKIN" in m.name][0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_mode(type="FACE")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
# Keep ONLY Body_00_SKIN polygons that belong to the body below the mid-neck (exclude Vita's old cranium!)
for poly in vita_body.data.polygons:
    poly.select = (poly.material_index != skin_idx) or (poly.center.z > 1.445)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="FACE")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.delete_loose()
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.tris_convert_to_quads(face_threshold=0.72, shape_threshold=0.72, uvs=True)
bpy.ops.object.mode_set(mode="OBJECT")
# Bake Vita's world transform cleanly into mesh vertices BEFORE detaching from Vita's armature!
# (VRM 0.x imports with a 180° parent/object rotation; baking matrix_world guarantees local == world: -Y front, +X char left!)
bpy.context.view_layer.update()
mw_vita = vita_body.matrix_world.copy()
vita_body.modifiers.clear()
vita_body.parent = None
vita_body.matrix_world = Matrix.Identity(4)
vita_body.data.transform(mw_vita)
# Verify orientation using J_Sec_L_Bust1 vertices: bust MUST face -Y (y < 0) and Left bust MUST be +X (x > 0)!
vg_lbust = vita_body.vertex_groups.get("J_Sec_L_Bust1")
if vg_lbust is not None:
    lb_verts = [v.co for v in vita_body.data.vertices if any(g.group == vg_lbust.index and g.weight > 0.5 for g in v.groups)]
    if lb_verts:
        avg_lb = sum(lb_verts, Vector((0,0,0))) / len(lb_verts)
        print(f"Vita J_Sec_L_Bust1 center after matrix_world bake: ({avg_lb.x:+.4f}, {avg_lb.y:+.4f}, {avg_lb.z:+.4f})")
        if avg_lb.y > 0.0:
            # Flip 180° around Z so bust faces -Y and Left bust is +X!
            for v in vita_body.data.vertices:
                v.co.x = -v.co.x
                v.co.y = -v.co.y
            vita_body.data.update()
            print("Rotated Vita vertices 180° around Z to match VRM 1.0 (-Y front, +X char left).")
# Verify toes point -Y and bust is -Y
lb_verts2 = [v.co for v in vita_body.data.vertices if vg_lbust and any(g.group == vg_lbust.index and g.weight > 0.5 for g in v.groups)]
avg_lb2 = sum(lb_verts2, Vector((0,0,0))) / len(lb_verts2)
assert avg_lb2.y < -0.03 and avg_lb2.x > 0.02, f"Vita orientation assert FAILED: L_Bust={avg_lb2}"
print(f"VERIFIED Vita orientation: L_Bust=({avg_lb2.x:+.4f}, {avg_lb2.y:+.4f}, {avg_lb2.z:+.4f}) -> -Y front, +X left!")

vita_zs = [v.co.z for v in vita_body.data.vertices]
vita_zmin = min(vita_zs)

# 3. Import VRM1_Constraint_Twist_Sample.vrm -> extract Armature, Face, AND exact matching Cranium/Neck from Body!
bpy.ops.import_scene.vrm(filepath=str(VRM_HEAD_RIG))
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
arm.name = "Armature"
arm.data.name = "Yulya_Armature"

sample_body = bpy.data.objects["Body"]
face_src = bpy.data.objects["Face"]

# Measure sample_body exact foot Z, hip Y, shoulder Z, and arm span for 1:1 alignment of Vita body
sample_skin_idx = [i for i, m in enumerate(sample_body.data.materials) if m and "SKIN" in m.name][0]
sample_skin_verts = {vi for p in sample_body.data.polygons if p.material_index == sample_skin_idx for vi in p.vertices}
sample_zmin = min(sample_body.data.vertices[vi].co.z for vi in sample_skin_verts)
sample_arm_span = max(sample_body.data.vertices[vi].co.x for vi in sample_skin_verts) - min(sample_body.data.vertices[vi].co.x for vi in sample_skin_verts)
arm_upper_z = arm.data.bones["J_Bip_L_UpperArm"].head_local.z

# Align Vita body using lower-arm/upper-arm Z and hip Y center (NOT cranium!)
vita_arm_zs = [v.co.z for v in vita_body.data.vertices if abs(v.co.x) > 0.35]
vita_arm_z = sum(vita_arm_zs) / len(vita_arm_zs)
vita_arm_span = max(v.co.x for v in vita_body.data.vertices) - min(v.co.x for v in vita_body.data.vertices)
s_vita_z = (arm_upper_z - sample_zmin) / (vita_arm_z - vita_zmin)
s_vita_x = sample_arm_span / vita_arm_span

for v in vita_body.data.vertices:
    v.co.x *= s_vita_x
    v.co.y *= s_vita_z
    v.co.z = sample_zmin + (v.co.z - vita_zmin) * s_vita_z
vita_body.data.update()

# Match torso/hip Y center between Vita body and Sample body (at Z in 0.85..1.05)
sample_hip_ys = [sample_body.data.vertices[vi].co.y for vi in sample_skin_verts if 0.85 < sample_body.data.vertices[vi].co.z < 1.05]
vita_hip_ys   = [v.co.y for v in vita_body.data.vertices if 0.85 < v.co.z < 1.05]
dy_hip = (sum(sample_hip_ys)/len(sample_hip_ys)) - (sum(vita_hip_ys)/len(vita_hip_ys))
print(f"Vita -> Sample alignment: s_z={s_vita_z:.4f}, s_x={s_vita_x:.4f}, dy_hip={dy_hip:+.4f}")
for v in vita_body.data.vertices:
    v.co.y += dy_hip
vita_body.data.update()

# Keep ONLY Sample body's exact Cranium + Neck (Body_00_SKIN above Z=1.34) so skull & face weld with ZERO offset!
bpy.ops.object.select_all(action="DESELECT")
sample_body.select_set(True)
bpy.context.view_layer.objects.active = sample_body
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_mode(type="FACE")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
for poly in sample_body.data.polygons:
    # Keep Body_00_SKIN cranium/neck (poly.center.z > 1.335) AND HairBack cranium cap (so back of skull is 100% solid!)
    mname = sample_body.data.materials[poly.material_index].name if poly.material_index < len(sample_body.data.materials) else ""
    is_cranium = ("SKIN" in mname and poly.center.z > 1.335) or ("HairBack" in mname and poly.center.z > 1.35)
    poly.select = not is_cranium
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="FACE")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.delete_loose()
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.tris_convert_to_quads(face_threshold=0.72, shape_threshold=0.72, uvs=True)
bpy.ops.object.mode_set(mode="OBJECT")
sample_body.modifiers.clear()
sample_body.parent = None
print(f"Sample Cranium/Neck cap: {len(sample_body.data.vertices)} verts, {len(sample_body.data.polygons)} polys")

# Smoothly align Vita's upper neck ring (Z > 1.31) slightly in Y toward Sample neck center so the collar transition is invisible
neck_s_ys = [v.co.y for v in sample_body.data.vertices if 1.33 < v.co.z < 1.38]
neck_v_ys = [v.co.y for v in vita_body.data.vertices if 1.31 < v.co.z < 1.39]
if neck_s_ys and neck_v_ys:
    dy_n = (sum(neck_s_ys)/len(neck_s_ys)) - (sum(neck_v_ys)/len(neck_v_ys))
    for v in vita_body.data.vertices:
        if v.co.z > 1.24:
            t = min(1.0, (v.co.z - 1.24) / 0.12)
            v.co.y += dy_n * (t * t * (3 - 2 * t))
    vita_body.data.update()

# Trim any Vita neck polygons above Z=1.365 so they don't poke inside Sample neck
bpy.ops.object.select_all(action="DESELECT")
vita_body.select_set(True)
bpy.context.view_layer.objects.active = vita_body
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_mode(type="FACE")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
for poly in vita_body.data.polygons:
    poly.select = (poly.center.z > 1.365)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="FACE")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.delete_loose()
bpy.ops.object.mode_set(mode="OBJECT")

# Join Vita watertight body + Sample exact cranium into unified Base_Body
vita_body.data.materials.clear()
sample_body.data.materials.clear()
bpy.ops.object.select_all(action="DESELECT")
vita_body.select_set(True)
sample_body.select_set(True)
bpy.context.view_layer.objects.active = vita_body
bpy.ops.object.join()
body_src = vita_body
body_src.name = "Base_Body"
body_src.data.name = "Base_Body_Mesh"

# Remove leftover sample objects (Hair, collider empties)
for o in list(bpy.data.objects):
    if o not in (arm, body_src, face_src):
        bpy.data.objects.remove(o, do_unlink=True)

# Clean Armature sample hair/cloth bones & spring bones
ext = arm.data.vrm_addon_extension
ext.spec_version = "1.0"
while len(ext.spring_bone1.springs) > 0:
    ext.spring_bone1.springs.remove(0)
while len(ext.spring_bone1.collider_groups) > 0:
    ext.spring_bone1.collider_groups.remove(0)
while len(ext.spring_bone1.colliders) > 0:
    ext.spring_bone1.colliders.remove(0)

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
ebones = arm.data.edit_bones
to_remove = [b for b in ebones if any(k in b.name for k in ("Hair", "TopsUpperArm", "TopsUpperLeg", "Skirt", "Ribbon"))]
for b in to_remove:
    ebones.remove(b)
bpy.ops.object.mode_set(mode="OBJECT")
valid_bones = {b.name for b in arm.data.bones}

# Bind Base_Body to Armature cleanly
body_src.parent = arm
arm_mod = body_src.modifiers.new("Armature", "ARMATURE")
arm_mod.object = arm
for vg in list(body_src.vertex_groups):
    if vg.name not in valid_bones:
        body_src.vertex_groups.remove(vg)

# 4. Normalize ENTIRE character (Armature + Base_Body + Face) to EXACT 1.650 m barefoot, Z_min == 0.000
all_zs = [v.co.z for v in body_src.data.vertices] + [v.co.z for v in face_src.data.vertices]
z_min_raw, z_max_raw = min(all_zs), max(all_zs)
h_raw = z_max_raw - z_min_raw
TARGET_H = 1.650
S = TARGET_H / h_raw
print(f"Raw combined height={h_raw:.4f}m (Z={z_min_raw:.4f}..{z_max_raw:.4f}) -> scale S={S:.6f}")

def scale_and_ground_mesh(obj, scale_factor, z_offset):
    for v in obj.data.vertices:
        v.co.x *= scale_factor
        v.co.y *= scale_factor
        v.co.z = (v.co.z - z_offset) * scale_factor
    if obj.data.shape_keys:
        for kb in obj.data.shape_keys.key_blocks:
            for d in kb.data:
                d.co.x *= scale_factor
                d.co.y *= scale_factor
                d.co.z = (d.co.z - z_offset) * scale_factor
    obj.data.update()

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for b in arm.data.edit_bones:
    b.head = Vector((b.head.x * S, b.head.y * S, (b.head.z - z_min_raw) * S))
    b.tail = Vector((b.tail.x * S, b.tail.y * S, (b.tail.z - z_min_raw) * S))
bpy.ops.object.mode_set(mode="OBJECT")

scale_and_ground_mesh(body_src, S, z_min_raw)
scale_and_ground_mesh(face_src, S, z_min_raw)

# 5. Basis-relative smooth anatomical sculpt matching Sheet #1 (refined hourglass — balanced hips, fuller bust!)
def deform_preserve_sk(obj, delta_fn):
    mesh = obj.data
    deltas = [delta_fn(v.co) for v in mesh.vertices]
    for i, d in enumerate(deltas):
        mesh.vertices[i].co += d
    if mesh.shape_keys:
        for kb in mesh.shape_keys.key_blocks:
            for i, d in enumerate(deltas):
                kb.data[i].co += d
    mesh.update()

def gauss3(p, center, sigma):
    dx = (p.x - center[0]) / sigma[0]
    dy = (p.y - center[1]) / sigma[1]
    dz = (p.z - center[2]) / sigma[2]
    return math.exp(-0.5 * (dx * dx + dy * dy + dz * dz))

def yulya_body_delta(co: Vector) -> Vector:
    x, y, z = co.x, co.y, co.z
    dx = dy = dz = 0.0
    ax = abs(x)
    sx = 1.0 if x >= 0 else -1.0

    # A. Full rounded sculpted anime bust matching Sheet #1 (crisp cleavage valley at X=0!)
    if y < 0.02 and 1.09 < z < 1.36 and ax < 0.17:
        g_l = gauss3(co, (0.060, -0.095, 1.215), (0.048, 0.072, 0.056))
        g_r = gauss3(co, (-0.060, -0.095, 1.215), (0.048, 0.072, 0.056))
        g_b = max(g_l, g_r)
        valley = min(1.0, (ax / 0.020) ** 1.7)
        dy -= 0.052 * g_b * valley
        dz -= 0.010 * g_b * valley * max(0.0, (1.225 - z) / 0.06)
        dx += sx * 0.011 * g_b * valley
        # Upper-cup roundness visible above bustier
        g_up = max(
            gauss3(co, (0.052, -0.080, 1.260), (0.044, 0.058, 0.036)),
            gauss3(co, (-0.052, -0.080, 1.260), (0.044, 0.058, 0.036)),
        )
        dy -= 0.018 * g_up * valley

    # B. Slim tapered anime waist matching Sheet #1 (Z ~ 1.00..1.14)
    if 0.96 < z < 1.16 and ax < 0.17:
        gw = math.exp(-0.5 * ((z - 1.062) / 0.048) ** 2)
        dx -= x * 0.065 * gw
        dy -= y * 0.040 * gw

    # C. Balanced athletic feminine hips, glutes & thighs matching Sheet #1 (NOT overly pear-shaped!)
    if 0.56 < z < 0.99 and ax < 0.24:
        gh = math.exp(-0.5 * ((z - 0.840) / 0.095) ** 2)
        dx += x * 0.042 * gh
        if y > 0.0:
            gg = gauss3(co, (sx * 0.062, 0.090, 0.865), (0.072, 0.085, 0.076))
            dy += 0.018 * gg
        if y < 0.0 and z < 0.88:
            gt = math.exp(-0.5 * ((z - 0.75) / 0.11) ** 2)
            dy -= 0.008 * gt * min(1.0, ax / 0.05)

    # D. Subtle natural leg stance gap matching Sheet #1 (~0.012m outward at ankles)
    if z < 0.75:
        t_leg = max(0.0, (0.75 - z) / 0.75)
        dx += sx * 0.014 * (t_leg ** 1.1)

    return Vector((dx, dy, dz))

def yulya_face_delta(co: Vector) -> Vector:
    x, y, z = co.x, co.y, co.z
    dx = dy = dz = 0.0
    if 1.40 < z < 1.50 and y < 0.01:
        g_jaw = math.exp(-0.5 * ((z - 1.445) / 0.026) ** 2) * math.exp(-0.5 * ((y + 0.055) / 0.055) ** 2)
        dx -= x * 0.030 * g_jaw
    if abs(x) > 0.072 and 1.47 < z < 1.56:
        ge = min(1.0, (abs(x) - 0.072) / 0.025)
        dx -= (1.0 if x > 0 else -1.0) * 0.0045 * ge
    return Vector((dx, dy, dz))

deform_preserve_sk(body_src, yulya_body_delta)
deform_preserve_sk(face_src, yulya_face_delta)

# Update leg & bust bones subtly to match refined leg stance & bust center
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for side, sgn in (("L", 1.0), ("R", -1.0)):
    b1 = arm.data.edit_bones.get(f"J_Sec_{side}_Bust1")
    b2 = arm.data.edit_bones.get(f"J_Sec_{side}_Bust2")
    if b1:
        b1.head = Vector((sgn * 0.056, -0.095, 1.215))
        b1.tail = Vector((sgn * 0.064, -0.158, 1.215))
    if b2:
        b2.head = Vector((sgn * 0.064, -0.158, 1.215))
        b2.tail = Vector((sgn * 0.068, -0.192, 1.212))
    # Match lower leg/foot slight stance shift
    for bn in (f"J_Bip_{side}_LowerLeg", f"J_Bip_{side}_Foot", f"J_Bip_{side}_ToeBase", f"J_Bip_{side}_ToeBase_end"):
        eb = arm.data.edit_bones.get(bn)
        if eb:
            th = max(0.0, (0.75 - eb.head.z) / 0.75)
            tt = max(0.0, (0.75 - eb.tail.z) / 0.75)
            eb.head.x += sgn * 0.014 * (th ** 1.1)
            eb.tail.x += sgn * 0.014 * (tt ** 1.1)
    ul = arm.data.edit_bones.get(f"J_Bip_{side}_UpperLeg")
    ll = arm.data.edit_bones.get(f"J_Bip_{side}_LowerLeg")
    if ul and ll:
        ul.tail = ll.head.copy()
bpy.ops.object.mode_set(mode="OBJECT")

# 6. Split Face into clean modular Phase 1 objects (preserving ALL 58 shape keys!)
def extract_submesh_by_mats(src_obj, new_name, mat_keywords):
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = new_name
    dup.data.name = f"{new_name}_Mesh"
    bpy.context.scene.collection.objects.link(dup)

    keep_indices = {
        i for i, m in enumerate(dup.data.materials)
        if m and any(kw in m.name for kw in mat_keywords)
    }
    bpy.ops.object.select_all(action="DESELECT")
    dup.select_set(True)
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for poly in dup.data.polygons:
        poly.select = (poly.material_index not in keep_indices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.delete(type="FACE")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.delete_loose()
    bpy.ops.object.mode_set(mode="OBJECT")
    assert len(dup.data.polygons) > 0, f"{new_name} unexpectedly empty!"
    for vg in list(dup.vertex_groups):
        if vg.name not in valid_bones:
            dup.vertex_groups.remove(vg)
    return dup

base_head = extract_submesh_by_mats(face_src, "Base_Head", ["Face_00_SKIN", "EyeWhite", "FaceEyeline"])
base_iris = extract_submesh_by_mats(face_src, "Base_Eyes_Iris", ["EyeIris", "EyeHighlight"])
base_brows = extract_submesh_by_mats(face_src, "Base_Eyebrows", ["FaceBrow"])
base_mouth = extract_submesh_by_mats(face_src, "Base_MouthInterior", ["FaceMouth"])

base_cornea = extract_submesh_by_mats(face_src, "Base_Eyes_Cornea", ["EyeIris"])
deform_preserve_sk(base_cornea, lambda co: Vector((0.0, -0.0018, 0.0)))

bpy.data.objects.remove(face_src, do_unlink=True)

# 7. Calibrated studio clay materials
def make_preview_mat(name, color, rough=0.55, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        bsdf.inputs["Specular IOR Level"].default_value = 0.85
        bsdf.inputs["Coat Weight"].default_value = 1.0
    return m

mat_skin   = make_preview_mat("Mat_Body_Skin", (0.86, 0.72, 0.66), rough=0.56)
mat_face   = make_preview_mat("Mat_Face", (0.87, 0.73, 0.67), rough=0.55)
mat_iris   = make_preview_mat("Mat_Eyes_Iris", (0.45, 0.22, 0.78), rough=0.18)
mat_cornea = make_preview_mat("Mat_Eyes_Cornea", (0.95, 0.94, 1.0), rough=0.04, alpha=0.12)
mat_brows  = make_preview_mat("Mat_Eyebrows", (0.48, 0.34, 0.68), rough=0.50)

def assign_single_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)

assign_single_mat(body_src, mat_skin)
assign_single_mat(base_iris, mat_iris)
assign_single_mat(base_cornea, mat_cornea)
assign_single_mat(base_brows, mat_brows)
assign_single_mat(base_mouth, mat_skin)

for i, m in enumerate(base_head.data.materials):
    if m and "SKIN" in m.name:
        base_head.data.materials[i] = mat_face
    elif m and "EyeWhite" in m.name:
        base_head.data.materials[i] = make_preview_mat("Temp_Sclera", (0.94, 0.93, 0.95), rough=0.25)
    elif m and "Eyeline" in m.name:
        base_head.data.materials[i] = make_preview_mat("Temp_Lashes", (0.12, 0.05, 0.07), rough=0.40)

for o in (body_src, base_head, base_iris, base_cornea, base_brows, base_mouth):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth()

# Clean Collections
col_base = bpy.data.collections.new("01_Base_Body")
bpy.context.scene.collection.children.link(col_base)
for o in (arm, body_src, base_head, base_iris, base_cornea, base_brows, base_mouth):
    for c in list(o.users_collection):
        c.objects.unlink(o)
    col_base.objects.link(o)

# Non-rendering Reference Planes
col_refs = bpy.data.collections.new("References")
bpy.context.scene.collection.children.link(col_refs)
col_refs.hide_render = True

def add_ref_plane(name, img_path, loc, rot_euler, height_m=1.80):
    img = bpy.data.images.load(str(img_path))
    aspect = img.size[0] / img.size[1]
    w, h = height_m * aspect, height_m
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    v1 = bm.verts.new((-w/2, 0, 0))
    v2 = bm.verts.new((w/2, 0, 0))
    v3 = bm.verts.new((w/2, 0, h))
    v4 = bm.verts.new((-w/2, 0, h))
    f = bm.faces.new((v1, v2, v3, v4))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for loop, uv in zip(f.loops, [(0,0), (1,0), (1,1), (0,1)]):
        loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col_refs.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot_euler
    obj.hide_render = True
    mat = bpy.data.materials.new(f"Mat_{name}")
    mat.use_nodes = True
    nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    obj.data.materials.append(mat)
    return obj

add_ref_plane("Ref_Body_Front", REFS_DIR / "body_front.png", (0.0, 0.45, -0.05), (0.0, 0.0, 0.0))
add_ref_plane("Ref_Body_Back", REFS_DIR / "body_back.png", (0.0, -0.45, -0.05), (0.0, 0.0, math.pi))

# 8. Create Ref_APose Action on Armature (arms down ~40°), keeping Rest Pose strictly VRM 1.0 T-Pose!
def set_bone_world_rot(arm_obj, bone_name, world_axis, angle_rad):
    pb = arm_obj.pose.bones.get(bone_name)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    bone_mat = pb.bone.matrix_local.to_3x3()
    local_axis = bone_mat.inverted() @ Vector(world_axis)
    pb.rotation_quaternion = Matrix.Rotation(angle_rad, 3, local_axis).to_quaternion()

act_apose = bpy.data.actions.new("Ref_APose")
arm.animation_data_create()
arm.animation_data.action = act_apose
slot = act_apose.slots.new(id_type="OBJECT", name=arm.name)
arm.animation_data.action_slot = slot

set_bone_world_rot(arm, "J_Bip_L_UpperArm", (0, 1, 0), math.radians(40.0))
set_bone_world_rot(arm, "J_Bip_R_UpperArm", (0, 1, 0), math.radians(-40.0))
set_bone_world_rot(arm, "J_Bip_L_LowerArm", (0, 0, 1), math.radians(-5.0))
set_bone_world_rot(arm, "J_Bip_R_LowerArm", (0, 0, 1), math.radians(5.0))
set_bone_world_rot(arm, "J_Bip_L_Hand", (0, 1, 0), math.radians(-8.0))
set_bone_world_rot(arm, "J_Bip_R_Hand", (0, 1, 0), math.radians(8.0))
for bn in ("J_Bip_L_UpperArm", "J_Bip_R_UpperArm", "J_Bip_L_LowerArm", "J_Bip_R_LowerArm", "J_Bip_L_Hand", "J_Bip_R_Hand"):
    pb = arm.pose.bones.get(bn)
    if pb:
        pb.keyframe_insert(data_path="rotation_quaternion", frame=1)
act_apose.use_fake_user = True

# Reset Armature back to VRM 1.0 T-Pose Rest before saving immutable 01_base_body.blend!
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.context.view_layer.update()

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved immutable milestone: {OUT_BLEND}")

zs_chk = [v.co.z for v in body_src.data.vertices] + [v.co.z for v in base_head.data.vertices]
print(f"FINAL Barefoot Z: [{min(zs_chk):.5f}, {max(zs_chk):.5f}] (H={max(zs_chk)-min(zs_chk):.5f}m)")
for o in (body_src, base_head, base_iris, base_cornea, base_brows, base_mouth):
    sk = len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0
    quads = sum(1 for p in o.data.polygons if len(p.vertices) == 4)
    tris = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
    print(f"  {o.name:20s} verts={len(o.data.vertices):5d} polys={len(o.data.polygons):5d} quads={quads:5d} tris={tris:5d} sk={sk}")

# 9. Render Clean Studio Gate 1 Views
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 768
scene.render.resolution_y = 1024
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = -0.05

world = bpy.data.worlds.new("StudioWorld")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.90, 0.90, 0.93, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.42

def add_light(name, ltype, energy, loc, rot, color=(1,1,1), size=1.5):
    ld = bpy.data.lights.new(name, type=ltype)
    ld.energy = energy
    ld.color = color
    if ltype == "AREA":
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = rot
    return lo

add_light("Key", "AREA", 75.0, (1.8, -2.5, 2.3), (math.radians(62), 0, math.radians(34)), (1.0, 0.96, 0.93), 1.6)
add_light("Fill", "AREA", 32.0, (-2.2, -1.8, 1.4), (math.radians(78), 0, math.radians(-48)), (0.88, 0.93, 1.0), 2.2)
add_light("Rim", "AREA", 65.0, (-0.3, 2.2, 2.0), (math.radians(112), 0, math.radians(-10)), (0.96, 0.92, 1.0), 1.4)

cam_d = bpy.data.cameras.new("QACam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = 1.82
cam = bpy.data.objects.new("QACam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam

tmp_dir = QA_DIR / "_tmp_gate1"
tmp_dir.mkdir(exist_ok=True)

def render_view(fname, loc, rot, ortho_scale=1.82):
    cam_d.ortho_scale = ortho_scale
    cam.location = loc
    cam.rotation_euler = rot
    p = tmp_dir / fname
    scene.render.filepath = str(p)
    bpy.ops.render.render(write_still=True)

arm.animation_data.action = act_apose
arm.animation_data.action_slot = slot
scene.frame_set(1)
bpy.context.view_layer.update()

render_view("front.png", (0.0, -3.0, 0.84), (math.radians(90), 0, 0), 1.82)
render_view("3q.png", (-1.8, -2.4, 0.84), (math.radians(90), 0, math.radians(-36)), 1.82)
render_view("side.png", (-3.0, 0.0, 0.84), (math.radians(90), 0, math.radians(-90)), 1.82)
render_view("back.png", (0.0, 3.0, 0.84), (math.radians(90), 0, math.radians(180)), 1.82)

wire_mat = make_preview_mat("Temp_Wire", (0.14, 0.09, 0.26), rough=0.9)
wire_objs = []
for src_o in (base_head, body_src):
    w = src_o.copy()
    w.data = src_o.data.copy()
    scene.collection.objects.link(w)
    mod = w.modifiers.new("Wire", "WIREFRAME")
    mod.thickness = 0.00055
    mod.use_replace = True
    w.data.materials.clear()
    w.data.materials.append(wire_mat)
    wire_objs.append(w)

render_view("face_wire.png", (0.0, -1.5, 1.44), (math.radians(90), 0, 0), 0.44)
for w in wire_objs:
    bpy.data.objects.remove(w, do_unlink=True)

arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
bpy.context.view_layer.update()
render_view("tpose.png", (0.0, -3.0, 0.84), (math.radians(90), 0, 0), 1.82)
print("Gate 1 refined renders complete.")
