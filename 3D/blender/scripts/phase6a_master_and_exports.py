"""Phase 6A: Save packed Master source (blender/Yulya_Unit7_Master.blend) and cleanly export:
  - exports/Yulya_Unit7.vrm (VRM 1.0 with MToon10, 18+2 expressions, LookAt, 26 SpringBones, 12 Colliders, Roll Constraints)
  - exports/Yulya_Unit7_Unity.fbx (Unity Humanoid FBX with custom split normals, 116 shape keys, 5 animations)
  - exports/Yulya_Unit7_Web.glb (glTF 2.0 +Y Up, WebP textures, NLA tracks)
  - exports/clips/{idle,walk,wave}.glb (standalone humanoid clips for @pixiv/three-vrm)"""
import os
from pathlib import Path
import bpy

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
IN_BLEND = ROOT / "blender" / "04_rigged_animated.blend"
MASTER_BLEND = ROOT / "blender" / "Yulya_Unit7_Master.blend"
EXP_DIR = ROOT / "exports"
CLIPS_DIR = EXP_DIR / "clips"
TEX_DIR = ROOT / "textures"
EXP_DIR.mkdir(parents=True, exist_ok=True)
CLIPS_DIR.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(IN_BLEND))

arm = bpy.data.objects["Armature"]
char_names = [
    "Base_Body", "Base_Head", "Base_Eyes_Iris", "Base_Eyes_Cornea", "Base_Eyebrows", "Base_MouthInterior",
    "Hair_System", "Outfit_Bustier_Choker", "Outfit_Skirt_Belt_Straps", "Outfit_ArmStraps_R",
    "Outfit_Boots", "Outfit_Jacket_Unit7",
]
char_objs = [bpy.data.objects[n] for n in char_names]

# Ensure Rest T-Pose & all shape keys at 0.0
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)
for o in char_objs:
    if o.data.shape_keys:
        for kb in o.data.shape_keys.key_blocks:
            kb.value = 0.0

# Configure VRM 1.0 Metadata cleanly
ext = arm.data.vrm_addon_extension
ext.spec_version = "1.0"
meta = ext.vrm1.meta
meta.vrm_name = "Yulya (Unit 7)"
meta.version = "1.0.0"
while len(meta.authors) > 0:
    meta.authors.remove(0)
a_entry = meta.authors.add()
a_entry.value = "Yulya Unit 7 AAA Production"
meta.avatar_permission = "everyone"
meta.commercial_usage = "personalNonProfit"
meta.allow_redistribution = True
meta.modification = "allowModificationRedistribution"

# 1. Pack textures & Save Clean Master Source (`blender/Yulya_Unit7_Master.blend`) with preview outlines intact!
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(MASTER_BLEND))
print(f"Saved packed master source: {MASTER_BLEND}")

# 2. EXPORT PREP (in-memory only — NEVER touch saved Master.blend!):
#    - Remove non-character helper objects (References, Maquette_Guides, Cameras, Lights)
#    - Remove ALL PREVIEW_NPR_Outline Geometry Nodes modifiers so zero doubled outline hulls export!
#    - Un-hide BOTH Outfit_Jacket_Unit7 AND Outfit_ArmStraps_R so runtime toggle works in Unity & Web!
keep_set = set(char_objs) | {arm}
# Also keep VRM collider empty objects AND their capsule tail child empties!
for c in ext.spring_bone1.colliders:
    if c.bpy_object:
        keep_set.add(c.bpy_object)
        for ch in c.bpy_object.children_recursive:
            keep_set.add(ch)

for o in list(bpy.data.objects):
    if o not in keep_set:
        bpy.data.objects.remove(o, do_unlink=True)

for o in char_objs:
    o.hide_viewport = False
    o.hide_render = False
    for m in list(o.modifiers):
        if "PREVIEW_NPR_Outline" in m.name or m.type == "NODES":
            o.modifiers.remove(m)

# Verify Base_Head custom split normals STILL intact right before export!
head = bpy.data.objects["Base_Head"]
assert head.data.has_custom_normals, "Base_Head lost custom split normals!"

# Convert Blender Look-Dev Emission Cel nodes into clean MToon 1.0 / Principled BSDF export materials
# so VRM 1.0 (UniVRM & three-vrm), Unity FBX, and Web GLB ALL receive crisp 2K/4K Albedo textures + cel shade colors!
def setup_export_material(mat_name, alb_fname, shade_rgb, outline_width=0.0018, is_alpha=False, metallic=0.0, rough=0.55, emit_str=0.0):
    m = bpy.data.materials[mat_name]
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    im = None
    if alb_fname:
        im = bpy.data.images.load(str(TEX_DIR / alb_fname), check_existing=True)
        im.colorspace_settings.name = "sRGB"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = im
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if emit_str > 0.0:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emit_str
    else:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)

    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if is_alpha:
        bsdf.inputs["Alpha"].default_value = 0.12
        m.blend_method = "BLEND" if hasattr(m, "blend_method") else "OPAQUE"

    # Configure VRM 1.0 MToon 1.0 properties cleanly on every material!
    mtoon = m.vrm_addon_extension.mtoon1
    mtoon.enabled = True
    mtoon.alpha_mode = "BLEND" if is_alpha else "OPAQUE"
    mtoon.transparent_with_z_write = False
    mtoon.double_sided = (mat_name in ("Mat_Hair", "Mat_Outfit", "Mat_Eyebrows"))
    mtoon.pbr_metallic_roughness.base_color_factor = (1.0, 1.0, 1.0, 0.12 if is_alpha else 1.0)
    if im is not None:
        mtoon.pbr_metallic_roughness.base_color_texture.index.source = im
        mtoon.extensions.vrmc_materials_mtoon.shade_multiply_texture.index.source = im
    mtoon_ext = mtoon.extensions.vrmc_materials_mtoon
    mtoon_ext.shade_color_factor = shade_rgb
    mtoon_ext.shading_shift_factor = -0.06
    mtoon_ext.shading_toony_factor = 0.88
    mtoon_ext.gi_equalization_factor = 0.85
    if outline_width > 0.0:
        mtoon_ext.outline_width_mode = "worldCoordinates"
        mtoon_ext.outline_width_factor = outline_width
        mtoon_ext.outline_color_factor = (0.06, 0.035, 0.095)
        mtoon_ext.outline_lighting_mix_factor = 0.45
    else:
        mtoon_ext.outline_width_mode = "none"

setup_export_material("Mat_Face",        "Mat_Face_Albedo.png",       (0.86, 0.72, 0.74), outline_width=0.0008, rough=0.62)
setup_export_material("Mat_Eyes_Iris",   "Mat_Eyes_Iris_Albedo.png",  (0.92, 0.88, 0.98), outline_width=0.0,    rough=0.18, emit_str=0.12)
setup_export_material("Mat_Eyes_Cornea", None,                        (1.00, 1.00, 1.00), outline_width=0.0,    is_alpha=True, rough=0.03)
setup_export_material("Mat_Eyebrows",    "Mat_Eyebrows_Albedo.png",   (0.82, 0.72, 0.92), outline_width=0.0,    rough=0.55)
setup_export_material("Mat_Hair",        "Mat_Hair_Albedo.png",       (0.66, 0.52, 0.84), outline_width=0.0016, rough=0.38)
setup_export_material("Mat_Body_Skin",   "Mat_Body_Skin_Albedo.png",  (0.86, 0.72, 0.74), outline_width=0.0012, rough=0.58)
setup_export_material("Mat_Outfit",      "Mat_Outfit_Albedo.png",     (0.64, 0.56, 0.76), outline_width=0.0018, rough=0.36)
setup_export_material("Mat_Gems_Metal",  "Mat_Gems_Metal_Albedo.png", (0.72, 0.66, 0.88), outline_width=0.0010, metallic=0.65, rough=0.18, emit_str=0.22)

# Remove preview outline material from file
if "PREVIEW_Mat_Outline" in bpy.data.materials:
    bpy.data.materials.remove(bpy.data.materials["PREVIEW_Mat_Outline"])

bpy.context.view_layer.update()

# 3. EXPORT VRM 1.0 (`exports/Yulya_Unit7.vrm`)
vrm_path = EXP_DIR / "Yulya_Unit7.vrm"
print(f"Exporting VRM 1.0 -> {vrm_path} ...")
res_vrm = bpy.ops.export_scene.vrm(filepath=str(vrm_path), ignore_warning=True)
print("VRM export result:", res_vrm, "size:", vrm_path.stat().st_size if vrm_path.exists() else 0)
assert vrm_path.exists() and vrm_path.stat().st_size > 1_000_000, "VRM export failed or too small!"

# 4. EXPORT UNITY FBX (`exports/Yulya_Unit7_Unity.fbx`) — custom split normals, shape keys, all animations, no leaf bones!
fbx_path = EXP_DIR / "Yulya_Unit7_Unity.fbx"
print(f"Exporting Unity FBX -> {fbx_path} ...")
# Unmute NLA tracks for FBX/GLB animation baking
if arm.animation_data:
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
res_fbx = bpy.ops.export_scene.fbx(
    filepath=str(fbx_path),
    use_selection=False,
    apply_scale_options="FBX_SCALE_ALL",
    apply_unit_scale=True,
    object_types={"ARMATURE", "MESH"},
    use_mesh_modifiers=False,
    mesh_smooth_type="FACE",
    add_leaf_bones=False,
    bake_anim=True,
    bake_anim_use_all_bones=True,
    bake_anim_use_nla_strips=True,
    bake_anim_use_all_actions=True,
    path_mode="COPY",
    embed_textures=True,
)
print("FBX export result:", res_fbx, "size:", fbx_path.stat().st_size if fbx_path.exists() else 0)
assert fbx_path.exists() and fbx_path.stat().st_size > 1_000_000, "FBX export failed!"

# 5. EXPORT STANDALONE WEB GLB (`exports/Yulya_Unit7_Web.glb`) — +Y Up, NLA_TRACKS, WebP!
glb_path = EXP_DIR / "Yulya_Unit7_Web.glb"
print(f"Exporting Web GLB -> {glb_path} ...")
res_glb = bpy.ops.export_scene.gltf(
    filepath=str(glb_path),
    export_format="GLB",
    export_yup=True,
    export_image_format="WEBP",
    export_image_quality=88,
    export_normals=True,
    export_morph=True,
    export_morph_normal=False,
    export_skins=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    use_selection=False,
)
print("Web GLB export result:", res_glb, "size:", glb_path.stat().st_size if glb_path.exists() else 0)
assert glb_path.exists() and glb_path.stat().st_size > 500_000, "Web GLB export failed!"

# 6. EXPORT STANDALONE HUMANOID ANIMATION CLIPS (`exports/clips/{idle,walk,wave}.glb`) for @pixiv/three-vrm!
clip_map = [
    ("idle", "Idle_Breathing"),
    ("walk", "Walk_Cycle"),
    ("wave", "Greeting_Wave"),
]
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm

for cname, aname in clip_map:
    act = bpy.data.actions[aname]
    # Reset every pose bone to clean T-Pose identity before isolating single clip!
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    # Isolate single action on Armature
    for tr in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(tr)
    arm.animation_data.action = act
    arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_start = int(act.frame_range[0])
    bpy.context.scene.frame_end = int(act.frame_range[1])
    bpy.context.scene.frame_set(int(act.frame_range[0]))
    bpy.context.view_layer.update()
    cp = CLIPS_DIR / f"{cname}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(cp),
        export_format="GLB",
        export_yup=True,
        use_selection=True,
        export_animations=True,
        export_animation_mode="ACTIVE_ACTIONS",
    )
    print(f"Exported clip {cp.name}: {cp.stat().st_size} bytes")

print("ALL PHASE 6A EXPORTS COMPLETE!")
