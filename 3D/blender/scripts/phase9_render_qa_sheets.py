"""
Phase 9 — Final Production QA Render Suite (qa_01 through qa_05) from Yulya_Unit7_Master.blend.
Renders raw high-res panels using Blender 5.2 EEVEE; Python PIL stitches labeled contact sheets.
"""
import math
from pathlib import Path
import bpy
from mathutils import Vector, Euler

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
MASTER = ROOT / "blender" / "Yulya_Unit7_Master.blend"
TMP = ROOT / "qa_renders" / "_tmp_qa_final"
TMP.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(MASTER))
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0

arm = bpy.data.objects["Armature"]
jacket = bpy.data.objects["Outfit_Jacket_Unit7"]
armstraps = bpy.data.objects["Outfit_ArmStraps_R"]
head = bpy.data.objects["Base_Head"]
face_objs = [bpy.data.objects[n] for n in ("Base_Head", "Base_Eyes_Iris", "Base_Eyes_Cornea", "Base_Eyebrows", "Base_MouthInterior")]
char_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm]

# Ensure light architectural cyclorama background
world = scene.world or bpy.data.worlds.new("QA_World")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.935, 0.928, 0.958, 1.0)
    bg.inputs[1].default_value = 0.72

# Dedicated Studio Camera & Sun
for o in list(bpy.data.objects):
    if o.type in ("CAMERA", "LIGHT"):
        bpy.data.objects.remove(o, do_unlink=True)

cam_data = bpy.data.cameras.new("QA_Cam")
cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

sun_data = bpy.data.lights.new("QA_Sun", type="SUN")
sun_data.energy = 2.6
sun_data.angle = math.radians(1.0)
sun_obj = bpy.data.objects.new("QA_Sun", sun_data)
scene.collection.objects.link(sun_obj)

def aim_cam(pos, target, lens=65.0):
    cam_obj.location = Vector(pos)
    cam_data.lens = lens
    d = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

def set_sun_azimuth(deg):
    # Drive Yulya_Sun_Vector -> SunXYZ (updates Face SDF + ALL 8 cel shaders in lockstep!)
    rad = math.radians(deg)
    sx, sy, sz = math.sin(rad), -math.cos(rad), 0.25
    v = Vector((sx, sy, sz)).normalized()
    sun_obj.rotation_euler = (-v).to_track_quat("-Z", "Y").to_euler()
    sun_grp = bpy.data.node_groups.get("Yulya_Sun_Vector")
    if sun_grp:
        n_svec = sun_grp.nodes.get("SunXYZ")
        if n_svec:
            n_svec.inputs["X"].default_value = sx
            n_svec.inputs["Y"].default_value = sy
            n_svec.inputs["Z"].default_value = sz

def reset_pose():
    if arm.animation_data:
        arm.animation_data.action = None
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()

def set_apose():
    reset_pose()
    act = bpy.data.actions.get("StressTest_Extremes")
    if act:
        arm.animation_data_create()
        arm.animation_data.action = act
        arm.animation_data.action_slot = act.slots[0]
        scene.frame_set(2)
        bpy.context.view_layer.update()

def set_jacket(on: bool):
    jacket.hide_render = not on
    jacket.hide_viewport = not on
    armstraps.hide_render = on
    armstraps.hide_viewport = on

def set_expr(name: str):
    for o in face_objs:
        if not o.data.shape_keys:
            continue
        for kb in o.data.shape_keys.key_blocks:
            kb.value = 0.0
        if name and name != "Neutral" and name in o.data.shape_keys.key_blocks:
            o.data.shape_keys.key_blocks[name].value = 1.0
    bpy.context.view_layer.update()

def render_to(name: str, w=640, h=960):
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    p = TMP / name
    scene.render.filepath = str(p)
    bpy.ops.render.render(write_still=True)

# ------------------------------------------------------------------------------
# 1. QA_01 TURNAROUND: Jacket-ON (4 angles) + Jacket-OFF (4 angles) in Ref A-Pose
# ------------------------------------------------------------------------------
set_apose()
set_expr("Relaxed_Smile")
set_sun_azimuth(25)

angles = [("front", 0), ("34", 45), ("side", 90), ("back", 180)]
for mode, j_on in (("on", True), ("off", False)):
    set_jacket(j_on)
    for tag, deg in angles:
        rad = math.radians(deg)
        dist = 3.35
        px = dist * math.sin(rad)
        py = -dist * math.cos(rad)
        aim_cam((px, py, 0.94), (0.0, 0.0, 0.89), lens=54.0)
        render_to(f"qa01_{mode}_{tag}.png", 560, 880)

# ------------------------------------------------------------------------------
# 2. QA_02 EXPRESSIONS: All 6 Hero Presets (macro face framing)
# ------------------------------------------------------------------------------
set_apose()
set_jacket(True)
set_sun_azimuth(20)
aim_cam((0.0, -0.78, 1.56), (0.0, 0.0, 1.535), lens=72.0)
for ename in ("Neutral", "Relaxed_Smile", "Wink_L", "Wink_R", "Happy_Laugh", "Surprised"):
    set_expr(ename)
    render_to(f"qa02_expr_{ename}.png", 560, 560)

# ------------------------------------------------------------------------------
# 3. QA_03 FACE SDF 360 SUN SWEEP (8 angles: 0..315 deg)
# ------------------------------------------------------------------------------
set_expr("Neutral")
aim_cam((0.0, -0.76, 1.56), (0.0, 0.0, 1.535), lens=72.0)
for deg in (0, 45, 90, 135, 180, 225, 270, 315):
    set_sun_azimuth(deg)
    render_to(f"qa03_sdf_{deg:03d}.png", 520, 520)

# ------------------------------------------------------------------------------
# 4. QA_04 POSES & PHYSICS STRESS (8 panels covering all required stress poses)
# ------------------------------------------------------------------------------
set_sun_azimuth(25)
set_expr("Relaxed_Smile")
act_stress = bpy.data.actions["StressTest_Extremes"]
act_wave = bpy.data.actions["Greeting_Wave"]

def apply_action_frame(act, frame):
    reset_pose()
    arm.animation_data_create()
    arm.animation_data.action = act
    arm.animation_data.action_slot = act.slots[0]
    scene.frame_set(frame)
    bpy.context.view_layer.update()

set_jacket(True)
apply_action_frame(act_stress, 1); aim_cam((0.0, -3.65, 0.94), (0.0, 0.0, 0.89), 50.0); render_to("qa04_01_tpose.png", 560, 740)
apply_action_frame(act_stress, 2); aim_cam((0.0, -3.40, 0.94), (0.0, 0.0, 0.89), 52.0); render_to("qa04_02_apose.png", 560, 740)
apply_action_frame(act_stress, 3); aim_cam((0.0, -3.75, 1.08), (0.0, 0.0, 1.02), 50.0); render_to("qa04_03_arms170.png", 560, 740)
apply_action_frame(act_wave,  32); set_expr("Wink_L"); aim_cam((0.15, -3.35, 1.02), (0.0, 0.0, 0.95), 52.0); render_to("qa04_04_wave.png", 560, 740)
set_expr("Relaxed_Smile")
apply_action_frame(act_stress, 4); aim_cam((0.95, -2.95, 0.72), (0.0, 0.0, 0.65), 50.0); render_to("qa04_05_squat.png", 560, 740)
apply_action_frame(act_stress, 5); aim_cam((0.45, -3.35, 0.96), (0.0, 0.0, 0.92), 52.0); render_to("qa04_06_twist75.png", 560, 740)
apply_action_frame(act_stress, 6); aim_cam((0.0,  3.45, 1.00), (0.0, 0.0, 0.94), 52.0); render_to("qa04_07_hairsway_back.png", 560, 740)
set_jacket(False)
apply_action_frame(act_stress, 3); aim_cam((-0.85, -2.65, 1.25), (0.0, 0.0, 1.20), 54.0); render_to("qa04_08_jacketoff_arms.png", 560, 740)

# ------------------------------------------------------------------------------
# 5. QA_05 WIREFRAME, UV CHECKERBOARD & CUSTOM SPLIT NORMALS
# ------------------------------------------------------------------------------
set_apose()
set_jacket(False)
set_expr("Neutral")

# Disable PREVIEW_NPR_Outline during technical topology/UV/normal renders!
for o in char_objs:
    for mod in o.modifiers:
        if mod.name == "PREVIEW_NPR_Outline":
            mod.show_render = False

# 5A. Quad Wireframe Material (White clay + crisp violet wireframe lines)
mat_wire = bpy.data.materials.new("QA_Wireframe")
mat_wire.use_nodes = True
nt = mat_wire.node_tree
nt.nodes.clear()
out_w = nt.nodes.new("ShaderNodeOutputMaterial")
mix_w = nt.nodes.new("ShaderNodeMixShader")
bsdf_w = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf_w.inputs["Base Color"].default_value = (0.94, 0.92, 0.97, 1.0)
bsdf_w.inputs["Roughness"].default_value = 0.75
em_w = nt.nodes.new("ShaderNodeEmission")
em_w.inputs["Color"].default_value = (0.14, 0.08, 0.24, 1.0)
em_w.inputs["Strength"].default_value = 1.0
wf = nt.nodes.new("ShaderNodeWireframe")
wf.use_pixel_size = True
wf.inputs["Size"].default_value = 1.15
nt.links.new(wf.outputs["Fac"], mix_w.inputs["Fac"])
nt.links.new(bsdf_w.outputs["BSDF"], mix_w.inputs[1])
nt.links.new(em_w.outputs["Emission"], mix_w.inputs[2])
nt.links.new(mix_w.outputs["Shader"], out_w.inputs["Surface"])

# 5B. UV Checkerboard Material (high-contrast procedural UV grid)
mat_uv = bpy.data.materials.new("QA_UV_Checker")
mat_uv.use_nodes = True
nt_u = mat_uv.node_tree
nt_u.nodes.clear()
out_u = nt_u.nodes.new("ShaderNodeOutputMaterial")
em_u = nt_u.nodes.new("ShaderNodeEmission")
img_grid = bpy.data.images.new("QA_ColorGrid", 1024, 1024)
img_grid.generated_type = "COLOR_GRID"
tex_u = nt_u.nodes.new("ShaderNodeTexImage")
tex_u.image = img_grid
uv_nd = nt_u.nodes.new("ShaderNodeUVMap")
nt_u.links.new(uv_nd.outputs["UV"], tex_u.inputs["Vector"])
nt_u.links.new(tex_u.outputs["Color"], em_u.inputs["Color"])
nt_u.links.new(em_u.outputs["Emission"], out_u.inputs["Surface"])

# 5C. Custom Split Normals Visualization Material (World Normal * 0.5 + 0.5)
mat_norm = bpy.data.materials.new("QA_Normals")
mat_norm.use_nodes = True
nt_n = mat_norm.node_tree
nt_n.nodes.clear()
out_n = nt_n.nodes.new("ShaderNodeOutputMaterial")
em_n = nt_n.nodes.new("ShaderNodeEmission")
geom_n = nt_n.nodes.new("ShaderNodeNewGeometry")
vmul = nt_n.nodes.new("ShaderNodeVectorMath")
vmul.operation = "SCALE"
vmul.inputs["Scale"].default_value = 0.5
vadd = nt_n.nodes.new("ShaderNodeVectorMath")
vadd.operation = "ADD"
vadd.inputs[1].default_value = (0.5, 0.5, 0.5)
nt_n.links.new(geom_n.outputs["Normal"], vmul.inputs[0])
nt_n.links.new(vmul.outputs["Vector"], vadd.inputs[0])
nt_n.links.new(vadd.outputs["Vector"], em_n.inputs["Color"])
nt_n.links.new(em_n.outputs["Emission"], out_n.inputs["Surface"])

# Save original materials
orig_mats = {o.name: [s.material for s in o.material_slots] for o in char_objs}
def override_all_mats(m):
    for o in char_objs:
        if o.name == "Base_Eyes_Cornea":
            o.hide_render = True
            continue
        for s in o.material_slots:
            s.material = m

# Render 5A: Face/Joints Wireframe + Full Wireframe
override_all_mats(mat_wire)
aim_cam((0.0, -0.78, 1.54), (0.0, 0.0, 1.50), 68.0)
render_to("qa05_01_wire_face.png", 760, 760)
set_jacket(True)
aim_cam((0.45, -3.20, 0.94), (0.0, 0.0, 0.89), 52.0)
render_to("qa05_02_wire_body.png", 760, 760)

# Render 5B: UV Checkerboard Texel Density
override_all_mats(mat_uv)
set_jacket(False)
aim_cam((0.0, -3.10, 0.96), (0.0, 0.0, 0.89), 52.0)
render_to("qa05_03_uv_checker.png", 760, 760)

# Render 5C: Custom Split Normals (Face Macro showing smooth spherized anime normals!)
override_all_mats(mat_norm)
aim_cam((0.18, -0.74, 1.55), (0.0, 0.0, 1.525), 72.0)
render_to("qa05_04_custom_normals.png", 760, 760)

print("ALL PHASE 9 RAW QA PANELS RENDERED CLEANLY!")
