"""Phase 5B: Author all 52 Apple ARKit FACS blendshapes + 6 Hero Expressions + 18 VRM 1.0 bindings,
author 5 Slotted Action animations (Idle_Breathing, Walk_Cycle, Run_Cycle, Greeting_Wave, StressTest_Extremes),
save immutable blender/04_rigged_animated.blend, and render Gate 5 (Expressions 6-up + Extreme Poses Stress)."""
import math
from pathlib import Path
import bpy
from mathutils import Vector, Matrix

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
IN_BLEND = ROOT / "blender" / "04a_rigged.blend"
OUT_BLEND = ROOT / "blender" / "04_rigged_animated.blend"
TMP_EXPR = ROOT / "qa_renders" / "_tmp_gate5_expr"
TMP_POSE = ROOT / "qa_renders" / "_tmp_gate5_pose"
TMP_EXPR.mkdir(parents=True, exist_ok=True)
TMP_POSE.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(IN_BLEND))

arm       = bpy.data.objects["Armature"]
head      = bpy.data.objects["Base_Head"]
iris      = bpy.data.objects["Base_Eyes_Iris"]
cornea    = bpy.data.objects["Base_Eyes_Cornea"]
brows     = bpy.data.objects["Base_Eyebrows"]
mouth     = bpy.data.objects["Base_MouthInterior"]
jacket    = bpy.data.objects["Outfit_Jacket_Unit7"]
armstraps = bpy.data.objects["Outfit_ArmStraps_R"]

face_objs = [head, iris, cornea, brows, mouth]

# Refine Base_MouthInterior UVs cleanly into 3 crisp zones in Mat_Body_Skin (V=[0.85..0.97]):
#   U=[0.02..0.09] = crisp ivory upper teeth ONLY (front-upper row),
#   U=[0.13..0.20] = deep warm berry-rose inner mouth cavity,
#   U=[0.24..0.32] = soft coral-pink anime tongue!
uv_m = mouth.data.uv_layers.active
if uv_m:
    for p in mouth.data.polygons:
        c = p.center
        if c.z > 1.4845 and c.y < -0.056 and abs(c.x) < 0.022:
            u_t = 0.055  # crisp white upper teeth row!
        elif c.z < 1.480 and c.y < -0.044 and abs(c.x) < 0.018:
            u_t = 0.280  # coral-pink tongue!
        else:
            u_t = 0.165  # deep berry-rose inner mouth cavity!
        for li in p.loop_indices:
            uv_m.data[li].uv = (u_t, 0.91)
    # Reload updated Mat_Body_Skin_Albedo.png image buffer
    im_bs = bpy.data.images.get("Mat_Body_Skin_Albedo.png")
    if im_bs:
        im_bs.reload()

# ==============================================================================
# 1. SYNTHESIZE ALL 52 APPLE ARKIT FACS BLENDSHAPES + 6 HERO PRESETS (ZERO CLIPPING!)
# ==============================================================================
def get_delta_arr(obj, sk_name):
    kb = obj.data.shape_keys.key_blocks.get(sk_name)
    basis = obj.data.shape_keys.key_blocks["Basis"]
    n = len(basis.data)
    if kb is None:
        return [Vector((0, 0, 0)) for _ in range(n)]
    return [kb.data[i].co - basis.data[i].co for i in range(n)]

def side_mask(x, side):
    """Smooth left (+X) / right (-X) mask for splitting symmetric VRoid keys into L/R ARKit FACS keys."""
    if side == "L":
        return max(0.0, min(1.0, (x + 0.006) / 0.012))
    elif side == "R":
        return max(0.0, min(1.0, (-x + 0.006) / 0.012))
    return 1.0

def add_composite_sk(obj, new_name, terms, extra_fn=None):
    """Create shape key `new_name` as weighted sum of existing keys (with optional L/R mask & spatial delta)."""
    sks = obj.data.shape_keys.key_blocks
    basis = sks["Basis"]
    n = len(basis.data)
    acc = [Vector((0, 0, 0)) for _ in range(n)]
    for src_name, weight, side in terms:
        d = get_delta_arr(obj, src_name)
        for i in range(n):
            if d[i].length_squared > 1e-12:
                m = side_mask(basis.data[i].co.x, side)
                acc[i] += d[i] * (weight * m)
    if extra_fn is not None:
        for i in range(n):
            acc[i] += extra_fn(basis.data[i].co, obj.name)
    if new_name in sks:
        kb = sks[new_name]
    else:
        kb = obj.shape_key_add(name=new_name, from_mix=False)
    for i in range(n):
        kb.data[i].co = basis.data[i].co + acc[i]
    kb.value = 0.0
    return max((v.length for v in acc), default=0.0)

def gauss(co, c, s):
    return math.exp(-0.5 * (((co.x - c[0])/s[0])**2 + ((co.y - c[1])/s[1])**2 + ((co.z - c[2])/s[2])**2))

# Regional anatomical helpers for subtle ARKit keys (cheeks, nose sneer, jaw shift, tongue, eye gaze, lip roll)
def fn_eye_look(side, dx, dz):
    sgn = 1.0 if side == "L" else -1.0
    def _f(co, oname):
        if oname in ("Base_Eyes_Iris", "Base_Eyes_Cornea"):
            if (co.x >= 0 and side == "L") or (co.x < 0 and side == "R"):
                return Vector((dx * 0.0045, 0.0, dz * 0.0040))
        elif oname == "Base_Head":
            g = gauss(co, (sgn * 0.036, -0.072, 1.540), (0.022, 0.024, 0.018))
            return Vector((dx * 0.0012 * g, 0.0, dz * 0.0014 * g))
        return Vector((0, 0, 0))
    return _f

def fn_cheek_puff(co, oname):
    if oname == "Base_Head":
        g = max(gauss(co, (0.042, -0.062, 1.500), (0.024, 0.028, 0.022)),
                gauss(co, (-0.042, -0.062, 1.500), (0.024, 0.028, 0.022)))
        sx = 1.0 if co.x >= 0 else -1.0
        return Vector((sx * 0.0065 * g, -0.0055 * g, 0.0))
    return Vector((0, 0, 0))

def fn_cheek_squint(side):
    sgn = 1.0 if side == "L" else -1.0
    def _f(co, oname):
        if oname == "Base_Head":
            g = gauss(co, (sgn * 0.038, -0.068, 1.515), (0.024, 0.024, 0.018))
            return Vector((0.0, -0.0022 * g, 0.0042 * g))
        return Vector((0, 0, 0))
    return _f

def fn_nose_sneer(side):
    sgn = 1.0 if side == "L" else -1.0
    def _f(co, oname):
        if oname == "Base_Head":
            g = gauss(co, (sgn * 0.015, -0.082, 1.510), (0.015, 0.020, 0.016))
            return Vector((0.0, -0.0012 * g, 0.0038 * g))
        return Vector((0, 0, 0))
    return _f

def fn_mouth_shift(dx, dz=0.0, dy=0.0, side=None):
    def _f(co, oname):
        if oname in ("Base_Head", "Base_MouthInterior"):
            g = gauss(co, (0.0, -0.072, 1.482), (0.034, 0.030, 0.020))
            m = side_mask(co.x, side) if side else 1.0
            return Vector((dx * g * m, dy * g * m, dz * g * m))
        return Vector((0, 0, 0))
    return _f

def fn_tongue_out(co, oname):
    if oname == "Base_MouthInterior" and co.z < 1.486:
        return Vector((0.0, -0.014, -0.002))
    elif oname == "Base_Head":
        g = gauss(co, (0.0, -0.075, 1.478), (0.018, 0.020, 0.012))
        return Vector((0.0, -0.0015 * g, -0.0028 * g))
    return Vector((0, 0, 0))

def fn_brow_region(side, dz, inner_only=False, outer_only=False):
    sgn = 1.0 if side == "L" else (-1.0 if side == "R" else 0.0)
    def _f(co, oname):
        if oname in ("Base_Head", "Base_Eyebrows"):
            if inner_only:
                g = gauss(co, (0.0, -0.076, 1.576), (0.028, 0.024, 0.016))
            elif outer_only:
                g = gauss(co, (sgn * 0.052, -0.068, 1.576), (0.024, 0.024, 0.016))
            else:
                g = gauss(co, (sgn * 0.036, -0.074, 1.576), (0.028, 0.024, 0.016))
            return Vector((0.0, 0.0, dz * g))
        return Vector((0, 0, 0))
    return _f

# Exact 52 Apple ARKit FACS Blendshape definitions!
ARKIT_52 = {
    # Eyes (14)
    "eyeBlinkLeft":      ([("Face_Blendshape.Fcl_EYE_Close_L", 1.0, None)], None),
    "eyeBlinkRight":     ([("Face_Blendshape.Fcl_EYE_Close_R", 1.0, None)], None),
    "eyeLookDownLeft":   ([], fn_eye_look("L",  0.0, -1.0)),
    "eyeLookDownRight":  ([], fn_eye_look("R",  0.0, -1.0)),
    "eyeLookInLeft":     ([], fn_eye_look("L", -1.0,  0.0)),
    "eyeLookInRight":    ([], fn_eye_look("R",  1.0,  0.0)),
    "eyeLookOutLeft":    ([], fn_eye_look("L",  1.0,  0.0)),
    "eyeLookOutRight":   ([], fn_eye_look("R", -1.0,  0.0)),
    "eyeLookUpLeft":     ([], fn_eye_look("L",  0.0,  1.0)),
    "eyeLookUpRight":    ([], fn_eye_look("R",  0.0,  1.0)),
    "eyeSquintLeft":     ([("Face_Blendshape.Fcl_EYE_Joy_L", 0.55, None)], fn_cheek_squint("L")),
    "eyeSquintRight":    ([("Face_Blendshape.Fcl_EYE_Joy_R", 0.55, None)], fn_cheek_squint("R")),
    "eyeWideLeft":       ([("Face_Blendshape.Fcl_EYE_Surprised", 1.0, "L")], None),
    "eyeWideRight":      ([("Face_Blendshape.Fcl_EYE_Surprised", 1.0, "R")], None),
    # Jaw (4)
    "jawForward":        ([], fn_mouth_shift(0.0, -0.001, -0.0055)),
    "jawLeft":           ([], fn_mouth_shift( 0.006, 0.0, 0.0)),
    "jawOpen":           ([("Face_Blendshape.Fcl_MTH_A", 1.0, None)], None),
    "jawRight":          ([], fn_mouth_shift(-0.006, 0.0, 0.0)),
    # Mouth (23)
    "mouthClose":        ([("Face_Blendshape.Fcl_MTH_Close", 1.0, None)], fn_mouth_shift(0.0, 0.0015, 0.0)),
    "mouthFunnel":       ([("Face_Blendshape.Fcl_MTH_O", 1.0, None)], None),
    "mouthPucker":       ([("Face_Blendshape.Fcl_MTH_U", 1.0, None)], None),
    "mouthLeft":         ([], fn_mouth_shift( 0.0055, 0.0, 0.0)),
    "mouthRight":        ([], fn_mouth_shift(-0.0055, 0.0, 0.0)),
    "mouthSmileLeft":    ([("Face_Blendshape.Fcl_MTH_Fun", 1.0, "L")], fn_mouth_shift(0.002, 0.003, 0.0, "L")),
    "mouthSmileRight":   ([("Face_Blendshape.Fcl_MTH_Fun", 1.0, "R")], fn_mouth_shift(-0.002, 0.003, 0.0, "R")),
    "mouthFrownLeft":    ([("Face_Blendshape.Fcl_MTH_Sorrow", 1.0, "L")], None),
    "mouthFrownRight":   ([("Face_Blendshape.Fcl_MTH_Sorrow", 1.0, "R")], None),
    "mouthDimpleLeft":   ([("Face_Blendshape.Fcl_MTH_I", 0.55, "L")], fn_mouth_shift(0.003, 0.001, 0.002, "L")),
    "mouthDimpleRight":  ([("Face_Blendshape.Fcl_MTH_I", 0.55, "R")], fn_mouth_shift(-0.003, 0.001, 0.002, "R")),
    "mouthStretchLeft":  ([("Face_Blendshape.Fcl_MTH_E", 0.75, "L")], fn_mouth_shift(0.004, -0.002, 0.0, "L")),
    "mouthStretchRight": ([("Face_Blendshape.Fcl_MTH_E", 0.75, "R")], fn_mouth_shift(-0.004, -0.002, 0.0, "R")),
    "mouthRollLower":    ([("Face_Blendshape.Fcl_MTH_Small", 0.6, None)], fn_mouth_shift(0.0, 0.002, 0.003)),
    "mouthRollUpper":    ([("Face_Blendshape.Fcl_MTH_Small", 0.5, None)], fn_mouth_shift(0.0, -0.002, 0.003)),
    "mouthShrugLower":   ([("Face_Blendshape.Fcl_MTH_Up", 0.85, None)], fn_mouth_shift(0.0, 0.0025, -0.0015)),
    "mouthShrugUpper":   ([("Face_Blendshape.Fcl_MTH_Up", 0.70, None)], fn_mouth_shift(0.0, 0.0035, -0.002)),
    "mouthPressLeft":    ([("Face_Blendshape.Fcl_MTH_Close", 0.7, "L")], fn_mouth_shift(0.0, 0.001, 0.0025, "L")),
    "mouthPressRight":   ([("Face_Blendshape.Fcl_MTH_Close", 0.7, "R")], fn_mouth_shift(0.0, 0.001, 0.0025, "R")),
    "mouthLowerDownLeft": ([("Face_Blendshape.Fcl_MTH_Down", 0.8, "L")], fn_mouth_shift(0.0, -0.0035, 0.0, "L")),
    "mouthLowerDownRight":([("Face_Blendshape.Fcl_MTH_Down", 0.8, "R")], fn_mouth_shift(0.0, -0.0035, 0.0, "R")),
    "mouthUpperUpLeft":  ([("Face_Blendshape.Fcl_MTH_I", 0.65, "L")], fn_mouth_shift(0.0, 0.0035, -0.001, "L")),
    "mouthUpperUpRight": ([("Face_Blendshape.Fcl_MTH_I", 0.65, "R")], fn_mouth_shift(0.0, 0.0035, -0.001, "R")),
    # Brows (5)
    "browDownLeft":      ([("Face_Blendshape.Fcl_BRW_Angry", 1.0, "L")], fn_brow_region("L", -0.004)),
    "browDownRight":     ([("Face_Blendshape.Fcl_BRW_Angry", 1.0, "R")], fn_brow_region("R", -0.004)),
    "browInnerUp":       ([("Face_Blendshape.Fcl_BRW_Sorrow", 0.75, None)], fn_brow_region(None, 0.005, inner_only=True)),
    "browOuterUpLeft":   ([("Face_Blendshape.Fcl_BRW_Surprised", 0.85, "L")], fn_brow_region("L", 0.005, outer_only=True)),
    "browOuterUpRight":  ([("Face_Blendshape.Fcl_BRW_Surprised", 0.85, "R")], fn_brow_region("R", 0.005, outer_only=True)),
    # Cheeks, Nose, Tongue (6)
    "cheekPuff":         ([], fn_cheek_puff),
    "cheekSquintLeft":   ([], fn_cheek_squint("L")),
    "cheekSquintRight":  ([], fn_cheek_squint("R")),
    "noseSneerLeft":     ([], fn_nose_sneer("L")),
    "noseSneerRight":    ([], fn_nose_sneer("R")),
    "tongueOut":         ([("Face_Blendshape.Fcl_MTH_A", 0.45, None)], fn_tongue_out),
}
assert len(ARKIT_52) == 52

# Helper to prevent ANY iris/cornea poke-through when an eye closes in Wink_L / Wink_R / Happy_Laugh!
def fn_eye_retract(side):
    def _f(co, oname):
        if oname in ("Base_Eyes_Iris", "Base_Eyes_Cornea"):
            if side == "BOTH" or (side == "L" and co.x >= 0) or (side == "R" and co.x < 0):
                # Pull closed eyeball gently +6 mm back inside socket so ZERO purple iris ever clips eyelid!
                return Vector((0.0, 0.0065, 0.0))
        return Vector((0, 0, 0))
    return _f

# Also reinforce eyeBlinkLeft/Right iris retraction so blinks never clip!
ARKIT_52["eyeBlinkLeft"]  = ([("Face_Blendshape.Fcl_EYE_Close_L", 1.0, None)], fn_eye_retract("L"))
ARKIT_52["eyeBlinkRight"] = ([("Face_Blendshape.Fcl_EYE_Close_R", 1.0, None)], fn_eye_retract("R"))

print("Authoring all 52 Apple ARKit FACS Shape Keys across facial meshes...")
for sk_name, (terms, efn) in ARKIT_52.items():
    max_d = 0.0
    for obj in face_objs:
        d = add_composite_sk(obj, sk_name, terms, efn)
        if obj == head:
            max_d = d
    assert max_d > 0.0003, f"ARKit key {sk_name} has near-zero delta on Base_Head: {max_d}"
print("VERIFIED: All 52 Apple ARKit FACS Shape Keys non-zero on Base_Head!")

# 6 Hero Named Presets matching refs/expr_*.png 1:1!
# Note: Neutral is exact Basis rest (delta == 0.0, calm flat mouth!)
def fn_happy_teeth(co, oname):
    # Reveal crisp white ivory upper tooth bar clearly inside Happy_Laugh open smile!
    if oname == "Base_MouthInterior" and co.y < -0.036 and 1.482 < co.z < 1.502 and abs(co.x) < 0.025:
        return Vector((0.0, -0.0038, -0.0032))
    return Vector((0, 0, 0))

HERO_PRESETS = {
    "Neutral":       ([], None),  # exact flat-mouth rest state (delta == 0.0)!
    "Relaxed_Smile": ([("Face_Blendshape.Fcl_MTH_Fun", 0.72, None), ("Face_Blendshape.Fcl_BRW_Fun", 0.35, None)], fn_mouth_shift(0.0, 0.0020, 0.0)),
    "Wink_L":        ([("Face_Blendshape.Fcl_EYE_Joy_L", 1.0, None), ("Face_Blendshape.Fcl_MTH_Fun", 0.85, None), ("Face_Blendshape.Fcl_BRW_Fun", 0.45, None)],
                      lambda co, on: fn_eye_retract("L")(co, on) + fn_cheek_squint("L")(co, on) + fn_mouth_shift(0.0, 0.0022, 0.0)(co, on)),
    "Wink_R":        ([("Face_Blendshape.Fcl_EYE_Joy_R", 1.0, None), ("Face_Blendshape.Fcl_MTH_Fun", 0.85, None), ("Face_Blendshape.Fcl_BRW_Fun", 0.45, None)],
                      lambda co, on: fn_eye_retract("R")(co, on) + fn_cheek_squint("R")(co, on) + fn_mouth_shift(0.0, 0.0022, 0.0)(co, on)),
    "Happy_Laugh":   ([("Face_Blendshape.Fcl_EYE_Joy", 1.0, None), ("Face_Blendshape.Fcl_MTH_Joy", 0.90, None), ("Face_Blendshape.Fcl_MTH_A", 0.56, None), ("Face_Blendshape.Fcl_BRW_Joy", 0.65, None)],
                      lambda co, on: fn_eye_retract("BOTH")(co, on) + fn_cheek_squint("L")(co, on) + fn_cheek_squint("R")(co, on) + fn_happy_teeth(co, on)),
    "Surprised":     ([("Face_Blendshape.Fcl_EYE_Surprised", 0.95, None), ("Face_Blendshape.Fcl_BRW_Surprised", 1.0, None), ("Face_Blendshape.Fcl_MTH_O", 0.72, None), ("Face_Blendshape.Fcl_MTH_Surprised", 0.42, None)], None),
}

for p_name, (terms, efn) in HERO_PRESETS.items():
    for obj in face_objs:
        d = add_composite_sk(obj, p_name, terms, efn)
        if obj == head:
            print(f"  Hero Preset {p_name:15s}: max_delta = {d:.5f}m")
            if p_name == "Neutral":
                assert d == 0.0
            else:
                assert d > 0.001

# Verify Base_Head custom split normals STILL 100% intact after adding all 58 new keys!
assert head.data.has_custom_normals, "Custom split normals lost after adding ARKit-52 keys!"
print(f"VERIFIED: Base_Head now has {len(head.data.shape_keys.key_blocks)} total shape keys & custom split normals intact!")

# ==============================================================================
# 2. BIND ALL 18 VRM 1.0 STANDARD EXPRESSIONS + CUSTOM HERO PRESETS (`Wink_L`, `Wink_R`)!
# ==============================================================================
ext = arm.data.vrm_addon_extension
ext.spec_version = "1.0"
exprs = ext.vrm1.expressions

def bind_vrm_expr(expr_prop, sk_binds):
    """sk_binds = [(sk_name, weight), ...] bound across all 5 facial meshes."""
    while len(expr_prop.morph_target_binds) > 0:
        expr_prop.morph_target_binds.remove(0)
    for sk_name, w in sk_binds:
        for obj in face_objs:
            if sk_name in obj.data.shape_keys.key_blocks:
                mb = expr_prop.morph_target_binds.add()
                mb.node.mesh_object_name = obj.name
                mb.index = sk_name
                mb.weight = w

preset = exprs.preset
bind_vrm_expr(preset.neutral,     [])  # clean rest state!
bind_vrm_expr(preset.happy,       [("Happy_Laugh", 1.0)])
bind_vrm_expr(preset.relaxed,     [("Relaxed_Smile", 1.0)])
bind_vrm_expr(preset.surprised,   [("Surprised", 1.0)])
bind_vrm_expr(preset.angry,       [("Face_Blendshape.Fcl_ALL_Angry", 1.0)])
bind_vrm_expr(preset.sad,         [("Face_Blendshape.Fcl_ALL_Sorrow", 1.0)])
bind_vrm_expr(preset.blink,       [("eyeBlinkLeft", 1.0), ("eyeBlinkRight", 1.0)])
bind_vrm_expr(preset.blink_left,  [("eyeBlinkLeft", 1.0)])
bind_vrm_expr(preset.blink_right, [("eyeBlinkRight", 1.0)])
bind_vrm_expr(preset.aa,          [("Face_Blendshape.Fcl_MTH_A", 1.0)])
bind_vrm_expr(preset.ih,          [("Face_Blendshape.Fcl_MTH_I", 1.0)])
bind_vrm_expr(preset.ou,          [("Face_Blendshape.Fcl_MTH_U", 1.0)])  # VRM 1.0 standard is `ou`!
bind_vrm_expr(preset.ee,          [("Face_Blendshape.Fcl_MTH_E", 1.0)])
bind_vrm_expr(preset.oh,          [("Face_Blendshape.Fcl_MTH_O", 1.0)])
bind_vrm_expr(preset.look_up,     [("eyeLookUpLeft", 1.0), ("eyeLookUpRight", 1.0)])
bind_vrm_expr(preset.look_down,   [("eyeLookDownLeft", 1.0), ("eyeLookDownRight", 1.0)])
bind_vrm_expr(preset.look_left,   [("eyeLookOutLeft", 1.0), ("eyeLookInRight", 1.0)])
bind_vrm_expr(preset.look_right,  [("eyeLookInLeft", 1.0), ("eyeLookOutRight", 1.0)])

# Also register custom VRM 1.0 expressions `winkLeft` and `winkRight` (and `Wink_L` / `Wink_R`)!
while len(exprs.custom) > 0:
    exprs.custom.remove(0)
for cname, skn in (("winkLeft", "Wink_L"), ("winkRight", "Wink_R")):
    ce = exprs.custom.add()
    ce.custom_name = cname
    bind_vrm_expr(ce, [(skn, 1.0)])

# Configure VRM 1.0 LookAt (bone type, smooth natural eye range!)
la = ext.vrm1.look_at
la.type = "bone"
la.range_map_horizontal_inner.input_max_value = 90.0
la.range_map_horizontal_inner.output_scale = 10.0
la.range_map_horizontal_outer.input_max_value = 90.0
la.range_map_horizontal_outer.output_scale = 12.0
la.range_map_vertical_down.input_max_value = 90.0
la.range_map_vertical_down.output_scale = 8.0
la.range_map_vertical_up.input_max_value = 90.0
la.range_map_vertical_up.output_scale = 10.0

print("Bound all 18 VRM 1.0 standard expressions + custom winkLeft/winkRight + LookAt!")

# ==============================================================================
# 3. AUTHOR 5 CLEAN ANIMATION CLIPS (Blender 5.2 Slotted Actions + NLA Tracks!)
# ==============================================================================
def reset_pose():
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)

def rot_bone_world(bname, axis_angles):
    """Apply sequence of (world_axis, deg) rotations cleanly in bone-local quaternion space."""
    pb = arm.pose.bones.get(bname)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    bm = pb.bone.matrix_local.to_3x3()
    bminv = bm.inverted()
    mat = Matrix.Identity(3)
    for axis, deg in axis_angles:
        mat = Matrix.Rotation(math.radians(deg), 3, Vector(axis).normalized()) @ mat
    local_mat = bminv @ mat @ bm
    pb.rotation_quaternion = local_mat.to_quaternion()

def create_slotted_action(name):
    act = bpy.data.actions.get(name)
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    slot = act.slots.new(id_type="OBJECT", name=arm.name)
    arm.animation_data_create()
    arm.animation_data.action = act
    arm.animation_data.action_slot = slot
    return act, slot

def key_bones(frame, bone_names, include_loc=False):
    for bn in bone_names:
        pb = arm.pose.bones.get(bn)
        if pb:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
            if include_loc:
                pb.keyframe_insert(data_path="location", frame=frame)

# --- Clip 1: Idle_Breathing (120 frames @ 30fps loop — graceful anime stance, gentle breathing & hair sway) ---
act_idle, _ = create_slotted_action("Idle_Breathing")
idle_bones = [
    "J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_UpperChest", "J_Bip_C_Neck", "J_Bip_C_Head",
    "J_Bip_L_Shoulder", "J_Bip_R_Shoulder", "J_Bip_L_UpperArm", "J_Bip_R_UpperArm", "J_Bip_L_LowerArm", "J_Bip_R_LowerArm",
    "J_Bip_L_Hand", "J_Bip_R_Hand",
    "J_Bip_L_UpperLeg", "J_Bip_L_LowerLeg", "J_Bip_L_Foot", "J_Bip_R_UpperLeg", "J_Bip_R_LowerLeg", "J_Bip_R_Foot",
    "Ahoge_01", "Ahoge_02",
    "TwinTail_L_Mid_01", "TwinTail_L_Mid_03", "TwinTail_R_Mid_01", "TwinTail_R_Mid_03",
]
for f in (1, 31, 61, 91, 121):
    ph = 2 * math.pi * (f - 1) / 120.0
    breath = math.sin(ph)
    sway = math.sin(ph * 0.5)
    reset_pose()
    rot_bone_world("J_Bip_C_Spine",      [((1,0,0), 1.5 * breath), ((0,1,0), 1.2 * sway)])
    rot_bone_world("J_Bip_C_Chest",      [((1,0,0), 2.2 * breath)])
    rot_bone_world("J_Bip_C_UpperChest", [((1,0,0), 1.5 * breath)])
    rot_bone_world("J_Bip_C_Neck",       [((1,0,0), -1.2 * breath)])
    rot_bone_world("J_Bip_C_Head",       [((0,1,0), -2.5 * sway), ((0,0,1), 2.0 * math.sin(ph))])
    # Relaxed feminine anime idle arms (natural ~64° down, gentle elbow curve — zero jacket/hip clip!)
    rot_bone_world("J_Bip_L_UpperArm",   [((0,1,0), 64.0 + 1.5 * breath), ((0,0,1), -5.0)])
    rot_bone_world("J_Bip_R_UpperArm",   [((0,1,0), -64.0 - 1.5 * breath), ((0,0,1), 5.0)])
    rot_bone_world("J_Bip_L_LowerArm",   [((0,0,1), -15.0), ((1,0,0), -8.0)])
    rot_bone_world("J_Bip_R_LowerArm",   [((0,0,1), 15.0), ((1,0,0), -8.0)])
    rot_bone_world("J_Bip_L_Hand",       [((0,1,0), -10.0)])
    rot_bone_world("J_Bip_R_Hand",       [((0,1,0), 10.0)])
    rot_bone_world("Ahoge_01",           [((0,1,0), 4.0 * breath)])
    rot_bone_world("TwinTail_L_Mid_01",  [((0,1,0), 2.5 * breath)])
    rot_bone_world("TwinTail_R_Mid_01",  [((0,1,0), -2.5 * breath)])
    key_bones(f, idle_bones)

# --- Clip 2: Walk_Cycle (32 frames @ 30fps loop — crisp anime RPG feminine stride!) ---
act_walk, _ = create_slotted_action("Walk_Cycle")
walk_bones = [
    "J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_Head",
    "J_Bip_L_UpperLeg", "J_Bip_L_LowerLeg", "J_Bip_L_Foot",
    "J_Bip_R_UpperLeg", "J_Bip_R_LowerLeg", "J_Bip_R_Foot",
    "J_Bip_L_UpperArm", "J_Bip_L_LowerArm", "J_Bip_R_UpperArm", "J_Bip_R_LowerArm",
]
for f in range(1, 34, 4):
    ph = 2 * math.pi * (f - 1) / 32.0
    s = math.sin(ph)
    c = math.cos(ph)
    reset_pose()
    arm.pose.bones["J_Bip_C_Hips"].location = Vector((0.0, 0.0, -0.018 * abs(s)))
    rot_bone_world("J_Bip_C_Hips",     [((0,0,1), 6.0 * s), ((0,1,0), 3.0 * s)])
    rot_bone_world("J_Bip_C_Spine",    [((0,0,1), -4.0 * s)])
    rot_bone_world("J_Bip_C_Chest",    [((0,0,1), -4.0 * s)])
    # Legs stride forward/back (-X rotation swings leg FORWARD toward -Y; +X bends knee BACKWARD!)
    rot_bone_world("J_Bip_L_UpperLeg", [((1,0,0), -22.0 * s)])
    rot_bone_world("J_Bip_L_LowerLeg", [((1,0,0),  28.0 * max(0.0, -c) + 6.0)])
    rot_bone_world("J_Bip_L_Foot",     [((1,0,0), -10.0 * c)])
    rot_bone_world("J_Bip_R_UpperLeg", [((1,0,0),  22.0 * s)])
    rot_bone_world("J_Bip_R_LowerLeg", [((1,0,0),  28.0 * max(0.0, c) + 6.0)])
    rot_bone_world("J_Bip_R_Foot",     [((1,0,0),  10.0 * c)])
    # Counter-swinging arms
    rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 58.0), ((0,0,1), 16.0 * s)])
    rot_bone_world("J_Bip_L_LowerArm", [((0,0,1), -16.0 - 8.0 * max(0.0, -s))])
    rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), -58.0), ((0,0,1), 16.0 * s)])
    rot_bone_world("J_Bip_R_LowerArm", [((0,0,1), 16.0 + 8.0 * max(0.0, s))])
    key_bones(f, walk_bones, include_loc=(f >= 1))

# --- Clip 3: Run_Cycle (24 frames @ 30fps loop — dynamic anime RPG jog/run!) ---
act_run, _ = create_slotted_action("Run_Cycle")
for f in range(1, 26, 3):
    ph = 2 * math.pi * (f - 1) / 24.0
    s = math.sin(ph); c = math.cos(ph)
    reset_pose()
    arm.pose.bones["J_Bip_C_Hips"].location = Vector((0.0, 0.0, -0.035 * abs(s)))
    rot_bone_world("J_Bip_C_Hips",     [((1,0,0), -8.0), ((0,0,1), 9.0 * s)])
    rot_bone_world("J_Bip_C_Spine",    [((1,0,0), -6.0), ((0,0,1), -6.0 * s)])
    rot_bone_world("J_Bip_C_Head",     [((1,0,0), 10.0)])
    rot_bone_world("J_Bip_L_UpperLeg", [((1,0,0), -42.0 * s)])
    rot_bone_world("J_Bip_L_LowerLeg", [((1,0,0),  62.0 * max(0.0, -c) + 12.0)])
    rot_bone_world("J_Bip_R_UpperLeg", [((1,0,0),  42.0 * s)])
    rot_bone_world("J_Bip_R_LowerLeg", [((1,0,0),  62.0 * max(0.0, c) + 12.0)])
    rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 54.0), ((0,0,1), 32.0 * s)])
    rot_bone_world("J_Bip_L_LowerArm", [((0,0,1), -58.0)])
    rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), -54.0), ((0,0,1), 32.0 * s)])
    rot_bone_world("J_Bip_R_LowerArm", [((0,0,1), 58.0)])
    key_bones(f, walk_bones, include_loc=True)

# --- Clip 4: Greeting_Wave (90 frames @ 30fps — zero-clip outward right-arm wave + head tilt!) ---
act_wave, _ = create_slotted_action("Greeting_Wave")
wave_bones = [
    "J_Bip_C_Hips", "J_Bip_C_Spine", "J_Bip_C_Chest", "J_Bip_C_Head",
    "J_Bip_L_UpperArm", "J_Bip_L_LowerArm",
    "J_Bip_R_Shoulder", "J_Bip_R_UpperArm", "J_Bip_R_LowerArm", "J_Bip_R_Hand",
    "J_Bip_L_UpperLeg", "J_Bip_L_LowerLeg", "J_Bip_L_Foot", "J_Bip_R_UpperLeg", "J_Bip_R_LowerLeg", "J_Bip_R_Foot",
]
wave_keyframes = [
    (1,  -56.0, 14.0,  0.0,  0.0),   # relaxed idle start
    (18,  26.0, 82.0, -18.0, 8.0),   # raised outward clear of twin-tail & sleeve!
    (32,  32.0, 62.0,  16.0, 10.0),  # wave out
    (46,  24.0, 92.0, -18.0, 10.0),  # wave in
    (60,  32.0, 62.0,  16.0, 10.0),  # wave out
    (74,  24.0, 86.0, -12.0, 6.0),   # wave in
    (91, -56.0, 14.0,  0.0,  0.0),   # return smoothly to idle
]
for f, r_up_y, r_lo_y, r_hand_y, head_tilt in wave_keyframes:
    reset_pose()
    rot_bone_world("J_Bip_C_Spine",    [((0,1,0), -head_tilt * 0.25)])
    rot_bone_world("J_Bip_C_Head",     [((0,1,0), head_tilt), ((0,0,1), -head_tilt * 0.4)])
    rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 56.0), ((0,0,1), -6.0)])
    rot_bone_world("J_Bip_L_LowerArm", [((0,0,1), -16.0)])
    # Right arm raises cleanly OUTWARD + slightly FORWARD (-Y) so jacket sleeve NEVER clips torso or twin-tail!
    rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), r_up_y), ((0,0,1), -18.0 if r_up_y > 0 else 6.0)])
    rot_bone_world("J_Bip_R_LowerArm", [((0,1,0), r_lo_y), ((1,0,0), -18.0 if r_up_y > 0 else 0.0)])
    rot_bone_world("J_Bip_R_Hand",     [((0,1,0), r_hand_y)])
    key_bones(f, wave_bones)

# --- Clip 5: StressTest_Extremes (6 Diagnostic Frames for Gate 5 Stress QA!) ---
act_stress, _ = create_slotted_action("StressTest_Extremes")
stress_bones = [b.name for b in arm.pose.bones if any(k in b.name for k in (
    "Hips", "Spine", "Chest", "UpperChest", "Neck", "Head", "UpperArm", "LowerArm", "UpperLeg", "LowerLeg", "Foot",
    "TwinTail_", "Skirt_", "JacketStrap_"
))]

# Frame 1: VRM 1.0 T-Pose Rest
reset_pose()
key_bones(1, stress_bones, include_loc=True)

# Frame 2: Ref_APose
reset_pose()
rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 40.0)])
rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), -40.0)])
rot_bone_world("J_Bip_L_LowerArm", [((0,0,1), -5.0)])
rot_bone_world("J_Bip_R_LowerArm", [((0,0,1), 5.0)])
key_bones(2, stress_bones, include_loc=True)

# Frame 3: 170° Overhead Arms Up (extreme shoulder + jacket sleeve + bustier test!)
reset_pose()
rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), -80.0), ((0,0,1), -10.0)])
rot_bone_world("J_Bip_R_UpperArm", [((0,1,0),  80.0), ((0,0,1),  10.0)])
rot_bone_world("J_Bip_L_LowerArm", [((0,1,0), -8.0)])
rot_bone_world("J_Bip_R_LowerArm", [((0,1,0),  8.0)])
key_bones(3, stress_bones, include_loc=True)

# Frame 4: Deep Squat (-X swings thighs FORWARD toward -Y, +X bends knees BACKWARD, skirt glides smoothly OVER thighs with ZERO skin poke-through!)
reset_pose()
arm.pose.bones["J_Bip_C_Hips"].location = Vector((0.0, 0.05, -0.32))
rot_bone_world("J_Bip_C_Spine",    [((1,0,0),  16.0)])
rot_bone_world("J_Bip_L_UpperLeg", [((1,0,0), -72.0), ((0,1,0), -8.0)])
rot_bone_world("J_Bip_L_LowerLeg", [((1,0,0),  98.0)])
rot_bone_world("J_Bip_L_Foot",     [((1,0,0), -26.0)])
rot_bone_world("J_Bip_R_UpperLeg", [((1,0,0), -72.0), ((0,1,0),  8.0)])
rot_bone_world("J_Bip_R_LowerLeg", [((1,0,0),  98.0)])
rot_bone_world("J_Bip_R_Foot",     [((1,0,0), -26.0)])
rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 42.0), ((0,0,1), -28.0)])
rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), -42.0), ((0,0,1), 28.0)])
# Drape front & side skirt chains smoothly OVER thighs (-70deg at hip, +16deg downward knee drape so ZERO thigh clip AND ZERO flip-up!)
for tag in ("F", "FL", "FR"):
    rot_bone_world(f"Skirt_{tag}_01", [((1,0,0), -68.0)])
    rot_bone_world(f"Skirt_{tag}_02", [((1,0,0),  20.0)])
for tag in ("L", "R"):
    rot_bone_world(f"Skirt_{tag}_01", [((1,0,0), -44.0)])
    rot_bone_world(f"Skirt_{tag}_02", [((1,0,0),  12.0)])
rot_bone_world("HipChain_L_01", [((1,0,0), -48.0)])
rot_bone_world("HipChain_R_01", [((1,0,0), -48.0)])
key_bones(4, stress_bones, include_loc=True)

# Frame 5: 75° Spine Twist + Greeting Wave Arm + Dangling Strap Swing!
reset_pose()
rot_bone_world("J_Bip_C_Spine",      [((0,0,1), 25.0)])
rot_bone_world("J_Bip_C_Chest",      [((0,0,1), 25.0)])
rot_bone_world("J_Bip_C_UpperChest", [((0,0,1), 25.0)])
rot_bone_world("J_Bip_C_Head",       [((0,0,1), -45.0)])
rot_bone_world("J_Bip_L_UpperArm",   [((0,1,0), 52.0)])
rot_bone_world("J_Bip_R_UpperArm",   [((0,1,0), 26.0), ((0,0,1), -18.0)])
rot_bone_world("J_Bip_R_LowerArm",   [((0,1,0), 76.0)])
rot_bone_world("JacketStrap_L_01",   [((0,1,0), 16.0)])
rot_bone_world("JacketStrap_L_02",   [((0,1,0), 12.0)])
key_bones(5, stress_bones, include_loc=True)

# Frame 6: ±20° Twin-Tail Sway Back-View Stress Test (verifies ZERO spikes or arm-pulling on Hair_System!)
reset_pose()
rot_bone_world("J_Bip_L_UpperArm", [((0,1,0), 40.0)])
rot_bone_world("J_Bip_R_UpperArm", [((0,1,0), -40.0)])
for chain_sub in ("Out", "Mid", "In"):
    for i in range(1, 5):
        rot_bone_world(f"TwinTail_L_{chain_sub}_{i:02d}", [((0,1,0), -5.5), ((1,0,0), 3.0)])
        rot_bone_world(f"TwinTail_R_{chain_sub}_{i:02d}", [((0,1,0), -5.5), ((1,0,0), 3.0)])
key_bones(6, stress_bones, include_loc=True)

# Push all 4 gameplay animations cleanly into NLA Tracks so glTF/FBX exports ALL clips automatically!
arm.animation_data.action = None
for tr in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(tr)
for act_clip in (act_idle, act_walk, act_run, act_wave):
    tr = arm.animation_data.nla_tracks.new()
    tr.name = act_clip.name
    st = tr.strips.new(act_clip.name, int(act_clip.frame_range[0]), act_clip)
    st.action_slot = act_clip.slots[0]
    tr.mute = True

# Reset pose to VRM 1.0 T-Pose Rest & all shape keys to 0.0 before saving immutable 04_rigged_animated.blend!
reset_pose()
for obj in face_objs:
    for kb in obj.data.shape_keys.key_blocks:
        kb.value = 0.0
jacket.hide_viewport = False; jacket.hide_render = False
armstraps.hide_viewport = True; armstraps.hide_render = True
bpy.context.view_layer.update()

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved immutable milestone: {OUT_BLEND}")

# ==============================================================================
# 4. RENDER GATE 5 VERIFICATION SHEETS (6-UP EXPRESSIONS + 6 EXTREME STRESS POSES!)
# ==============================================================================
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = 0.0

world = bpy.data.worlds.get("AnimeGalleryWorld") or bpy.data.worlds.new("AnimeGalleryWorld")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.94, 0.94, 0.96, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

cam = bpy.data.objects.get("G5Cam")
if cam is None:
    cd = bpy.data.cameras.new("G5Cam")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("G5Cam", cd)
    scene.collection.objects.link(cam)
scene.camera = cam

# --- Sheet 5A: 6 Hero Expressions Close-Up (side-by-side vs refs/expr_*.png!) ---
scene.render.resolution_x = 512
scene.render.resolution_y = 512
cam.data.ortho_scale = 0.42
cam.location = (0.0, -1.5, 1.54)
cam.rotation_euler = (math.radians(90), 0, 0)
jacket.hide_render = True; armstraps.hide_render = False

for pname in ("Neutral", "Relaxed_Smile", "Wink_L", "Wink_R", "Happy_Laugh", "Surprised"):
    for obj in face_objs:
        for kb in obj.data.shape_keys.key_blocks:
            kb.value = 1.0 if kb.name == pname else 0.0
    bpy.context.view_layer.update()
    scene.render.filepath = str(TMP_EXPR / f"expr_{pname}.png")
    bpy.ops.render.render(write_still=True)

# Reset expressions cleanly to Relaxed_Smile for stress poses
for obj in face_objs:
    for kb in obj.data.shape_keys.key_blocks:
        kb.value = 1.0 if kb.name == "Relaxed_Smile" else 0.0

# --- Sheet 5B: 6 Extreme Stress Poses (Jacket-ON on T-Pose/A-Pose/170°/Twist, Jacket-OFF on Squat/HairSway Back!) ---
scene.render.resolution_x = 640
scene.render.resolution_y = 854
arm.animation_data.action = act_stress
arm.animation_data.action_slot = act_stress.slots[0]

stress_shots = [
    (1, "pose1_tpose.png",      True,  (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92),
    (2, "pose2_apose.png",      True,  (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92),
    (3, "pose3_arms170.png",    True,  (0.0, -3.0, 1.02), (math.radians(90), 0, 0), 2.15),
    (4, "pose4_squat.png",      False, (-1.6, -2.4, 0.68), (math.radians(90), 0, math.radians(-32)), 1.65),
    (5, "pose5_twist_wave.png", True,  (-1.0, -2.8, 0.90), (math.radians(90), 0, math.radians(-20)), 1.92),
    (6, "pose6_hair_sway.png",  False, (0.0,  3.0, 0.90), (math.radians(90), 0, math.radians(180)), 1.92),
]
for fr, fn, jkt_on, loc, rot, sc in stress_shots:
    scene.frame_set(fr)
    jacket.hide_render = not jkt_on
    armstraps.hide_render = jkt_on
    # Also activate Wink_L on Wave pose (frame 5)!
    for obj in face_objs:
        for kb in obj.data.shape_keys.key_blocks:
            kb.value = 1.0 if kb.name == ("Wink_L" if fr == 5 else "Relaxed_Smile") else 0.0
    bpy.context.view_layer.update()
    cam.data.ortho_scale = sc
    cam.location = loc
    cam.rotation_euler = rot
    scene.render.filepath = str(TMP_POSE / fn)
    bpy.ops.render.render(write_still=True)

print("Gate 5 renders complete!")
