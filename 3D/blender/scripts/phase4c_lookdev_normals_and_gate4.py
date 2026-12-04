"""Phase 4C: Wire all 8 AAA Anime Cel Shaders (including live 16-bit Face SDF, Hair Angel-Ring,
Opaque Fresnel Stockings, Selective Amethyst Glow), write Shape-Key-Safe BVHTree Spherized Face Normals,
write Smooth Averaged Outline_Normals + PREVIEW-ONLY Geometry Nodes Inverted-Hull Outlines,
save immutable blender/03_lookdev.blend, and render Gate 4 (Sun SDF Sweep + 8-Angle Look-Dev)."""
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
IN_BLEND = ROOT / "blender" / "03a_uv_ready.blend"
OUT_BLEND = ROOT / "blender" / "03_lookdev.blend"
TEX = ROOT / "textures"
TMP_SDF = ROOT / "qa_renders" / "_tmp_gate4_sdf"
TMP_LD  = ROOT / "qa_renders" / "_tmp_gate4_ld"
TMP_SDF.mkdir(parents=True, exist_ok=True)
TMP_LD.mkdir(parents=True, exist_ok=True)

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

# ==============================================================================
# 1. SHAPE-KEY-SAFE SPHERIZED CUSTOM FACE NORMALS (BVHTree + normals_split_custom_set!)
#    NEVER calls modifier_apply() or customdata_custom_splitnormals_clear()!
# ==============================================================================
print("Writing Shape-Key-Safe BVHTree Spherized Custom Face Normals onto Base_Head...")
sk_count_before = len(head.data.shape_keys.key_blocks) if head.data.shape_keys else 0
assert sk_count_before == 58, f"Expected 58 shape keys on Base_Head, got {sk_count_before}"

# Build smooth analytical ellipsoid proxy centered behind nose bridge (0.0, 0.016, 1.535), radii (0.095, 0.104, 0.118)
bm_ell = bmesh.new()
bmesh.ops.create_icosphere(bm_ell, subdivisions=4, radius=1.0)
ell_c = Vector((0.0, 0.016, 1.535))
ell_r = Vector((0.095, 0.104, 0.118))
for v in bm_ell.verts:
    v.co = Vector((ell_c.x + v.co.x * ell_r.x, ell_c.y + v.co.y * ell_r.y, ell_c.z + v.co.z * ell_r.z))
bm_ell.normal_update()
bvh_ell = BVHTree.FromBMesh(bm_ell)
bm_ell.free()

# Compute smooth blended per-loop normals (85% ellipsoid on cheek/forehead/chin skin, 15% on eyes/lips/sclera/lashes)
uv_h = head.data.uv_layers.active
loop_normals = []
for poly in head.data.polygons:
    for li in poly.loop_indices:
        vi = head.data.loops[li].vertex_index
        v = head.data.vertices[vi]
        orig_n = v.normal.normalized()
        uv = uv_h.data[li].uv
        # Sclera & lashes sit in V < 0.15 -> keep original crisp normals!
        if uv.y < 0.155:
            loop_normals.append(orig_n)
            continue
        loc, ell_n, _, _ = bvh_ell.find_nearest(v.co)
        if ell_n is None or ell_n.length < 1e-5:
            ell_n = (v.co - ell_c).normalized()
        else:
            ell_n = ell_n.normalized()
        # Preserve subtle crease definition around eye sockets & mouth opening
        is_lip = (abs(v.co.x) < 0.022 and 1.474 < v.co.z < 1.494 and v.co.y < -0.062)
        is_eye_rim = (0.015 < abs(v.co.x) < 0.056 and 1.522 < v.co.z < 1.556 and v.co.y < -0.055)
        w = 0.25 if (is_lip or is_eye_rim) else 0.88
        blended = orig_n.lerp(ell_n, w).normalized()
        loop_normals.append(blended)

head.data.normals_split_custom_set(loop_normals)
head.data.update()
assert head.data.has_custom_normals, "Custom split normals failed to set on Base_Head!"
assert len(head.data.shape_keys.key_blocks) == sk_count_before, "Shape Keys were altered!"
print(f"VERIFIED: Base_Head.has_custom_normals={head.data.has_custom_normals}, ShapeKeys={len(head.data.shape_keys.key_blocks)} intact!")

# ==============================================================================
# 2. TOPOLOGY-AVERAGED SMOOTH OUTLINE NORMALS + PREVIEW-ONLY GEOMETRY NODES OUTLINES
# ==============================================================================
print("Computing smooth averaged Outline_Normals vertex color attributes & PREVIEW_NPR_Outline...")
def write_smooth_outline_normals(obj, alpha_fn):
    mesh = obj.data
    # Group vertices by quantized spatial position (0.5 mm) so UV/sharp seams get bridged cleanly!
    buckets = {}
    for v in mesh.vertices:
        key = (round(v.co.x * 2000), round(v.co.y * 2000), round(v.co.z * 2000))
        buckets.setdefault(key, []).append(v.index)
    avg_nrms = [Vector((0, 0, 1))] * len(mesh.vertices)
    for idxs in buckets.values():
        s = Vector((0, 0, 0))
        for vi in idxs:
            s += mesh.vertices[vi].normal
        n = s.normalized() if s.length > 1e-6 else Vector((0, -1, 0))
        for vi in idxs:
            avg_nrms[vi] = n

    if "Outline_Normals" in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes["Outline_Normals"])
    ca = mesh.color_attributes.new(name="Outline_Normals", type="BYTE_COLOR", domain="POINT")
    for vi, n in enumerate(avg_nrms):
        a = max(0.0, min(1.0, alpha_fn(mesh.vertices[vi].co)))
        ca.data[vi].color = (n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5, a)

# Tapered outline weights: 0.0 inner face/nose, 0.35 jaw, delicate 0.42 front bangs -> 0.85 twin-tails, 0.95 outfit/boots!
write_smooth_outline_normals(head, lambda co: 0.0 if (abs(co.x) < 0.055 and co.y < -0.045 and 1.46 < co.z < 1.58) else 0.35)
write_smooth_outline_normals(body, lambda co: 0.55)
write_smooth_outline_normals(hair, lambda co: 0.40 if (co.y < -0.04 and abs(co.x) < 0.11) else 0.82)
write_smooth_outline_normals(bustier, lambda co: 0.85)
write_smooth_outline_normals(skirt, lambda co: 0.90)
write_smooth_outline_normals(armstraps, lambda co: 0.75)
write_smooth_outline_normals(boots, lambda co: 0.95)
write_smooth_outline_normals(jacket, lambda co: 0.95)

# Build reusable PREVIEW-ONLY Geometry Nodes Inverted-Hull Outline node group (explicitly excluded on export!)
mat_outline_prev = bpy.data.materials.new("PREVIEW_Mat_Outline")
mat_outline_prev.use_nodes = True
mat_outline_prev.use_backface_culling = True
nt_o = mat_outline_prev.node_tree
nt_o.nodes.clear()
out_o = nt_o.nodes.new("ShaderNodeOutputMaterial")
em_o = nt_o.nodes.new("ShaderNodeEmission")
em_o.inputs["Color"].default_value = (0.045, 0.025, 0.068, 1.0)  # deep anime plum-ink outline (NEVER harsh pure black!)
em_o.inputs["Strength"].default_value = 1.0
nt_o.links.new(em_o.outputs["Emission"], out_o.inputs["Surface"])

gn_group = bpy.data.node_groups.new("PREVIEW_NPR_Outline_GN", "GeometryNodeTree")
gn_group.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
gn_group.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
gn_group.interface.new_socket("Thickness", in_out="INPUT", socket_type="NodeSocketFloat").default_value = 0.0022

n_in   = gn_group.nodes.new("NodeGroupInput")
n_out  = gn_group.nodes.new("NodeGroupOutput")
n_join = gn_group.nodes.new("GeometryNodeJoinGeometry")
n_pos  = gn_group.nodes.new("GeometryNodeSetPosition")
n_flip = gn_group.nodes.new("GeometryNodeFlipFaces")
n_smat = gn_group.nodes.new("GeometryNodeSetMaterial")
n_smat.inputs["Material"].default_value = mat_outline_prev
n_nrm  = gn_group.nodes.new("GeometryNodeInputNormal")
n_attr = gn_group.nodes.new("GeometryNodeInputNamedAttribute")
n_attr.data_type = "FLOAT_COLOR"
n_attr.inputs["Name"].default_value = "Outline_Normals"
n_sep  = gn_group.nodes.new("FunctionNodeSeparateColor")
n_mul1 = gn_group.nodes.new("ShaderNodeMath"); n_mul1.operation = "MULTIPLY"
n_vsc  = gn_group.nodes.new("ShaderNodeVectorMath"); n_vsc.operation = "SCALE"

# Offset = Normal * (Thickness * Outline_Normals.Alpha)
gn_group.links.new(n_in.outputs["Geometry"], n_pos.inputs["Geometry"])
gn_group.links.new(n_attr.outputs["Attribute"], n_sep.inputs["Color"])
gn_group.links.new(n_sep.outputs["Alpha"], n_mul1.inputs[0])
gn_group.links.new(n_in.outputs["Thickness"], n_mul1.inputs[1])
gn_group.links.new(n_nrm.outputs["Normal"], n_vsc.inputs[0])
gn_group.links.new(n_mul1.outputs["Value"], n_vsc.inputs["Scale"])
gn_group.links.new(n_vsc.outputs["Vector"], n_pos.inputs["Offset"])

gn_group.links.new(n_pos.outputs["Geometry"], n_flip.inputs["Mesh"])
gn_group.links.new(n_flip.outputs["Mesh"], n_smat.inputs["Geometry"])
gn_group.links.new(n_in.outputs["Geometry"], n_join.inputs["Geometry"])
gn_group.links.new(n_smat.outputs["Geometry"], n_join.inputs["Geometry"])
gn_group.links.new(n_join.outputs["Geometry"], n_out.inputs["Geometry"])

for o in (head, body, hair, bustier, skirt, boots, jacket):
    mod = o.modifiers.new("PREVIEW_NPR_Outline", "NODES")
    mod.node_group = gn_group

# ==============================================================================
# 3. LOAD ALL TEXTURES & WIRE THE 8 AAA ANIME CEL SHADERS!
# ==============================================================================
def load_img(fname, colorspace="sRGB"):
    im = bpy.data.images.load(str(TEX / fname), check_existing=True)
    im.colorspace_settings.name = colorspace
    return im

im_face_alb = load_img("Mat_Face_Albedo.png", "sRGB")
im_face_ilm = load_img("Mat_Face_ILM.png", "Non-Color")
im_face_sdf = load_img("Face_SDF_16bit.png", "Non-Color")
im_eye_alb  = load_img("Mat_Eyes_Iris_Albedo.png", "sRGB")
im_brow_alb = load_img("Mat_Eyebrows_Albedo.png", "sRGB")
im_hair_alb = load_img("Mat_Hair_Albedo.png", "sRGB")
im_hair_ilm = load_img("Mat_Hair_ILM.png", "Non-Color")
im_hair_shf = load_img("Hair_Shift.png", "Non-Color")
im_body_alb = load_img("Mat_Body_Skin_Albedo.png", "sRGB")
im_body_ilm = load_img("Mat_Body_Skin_ILM.png", "Non-Color")
im_out_alb  = load_img("Mat_Outfit_Albedo.png", "sRGB")
im_out_ilm  = load_img("Mat_Outfit_ILM.png", "Non-Color")
im_gm_alb   = load_img("Mat_Gems_Metal_Albedo.png", "sRGB")
im_gm_ilm   = load_img("Mat_Gems_Metal_ILM.png", "Non-Color")

# Shared Sun Direction Value Group (so rotating the sun updates Face SDF + ALL toon shaders in lockstep!)
sun_grp = bpy.data.node_groups.new("Yulya_Sun_Vector", "ShaderNodeTree")
sun_grp.interface.new_socket("SunDir", in_out="OUTPUT", socket_type="NodeSocketVector")
n_svec = sun_grp.nodes.new("ShaderNodeCombineXYZ")
n_svec.name = "SunXYZ"
# Default studio front-right 30° key light (pointing FROM character TOWARD sun: -Y is front!)
n_svec.inputs["X"].default_value = 0.45
n_svec.inputs["Y"].default_value = -0.82
n_svec.inputs["Z"].default_value = 0.35
n_sout = sun_grp.nodes.new("NodeGroupOutput")
sun_grp.links.new(n_svec.outputs["Vector"], n_sout.inputs["SunDir"])

def set_sun_azimuth_deg(deg):
    """0° = direct front (-Y), 90° = char left (+X), 180° = back (+Y), 270° = char right (-X)."""
    rad = math.radians(deg)
    sx = math.sin(rad)
    sy = -math.cos(rad)
    n_svec.inputs["X"].default_value = sx
    n_svec.inputs["Y"].default_value = sy
    n_svec.inputs["Z"].default_value = 0.25

# Helper: Clean AAA Toon Shader Builder (uses Emission-driven stylized cel + Principled BSDF metadata for glTF/VRM!)
# In Blender 5.2 EEVEE, a clean ShaderNodeBsdfPrincipled + ShaderNodeShaderToRGB cel ramp OR analytic SunDir dot-product
# gives ZERO shadow-map acne and razor-crisp Genshin/WuWa cel shading!
def build_face_sdf_shader(mat):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    # Keep a clean Principled BSDF connected to Albedo ONLY as unlinked/exported metadata? No: glTF exporter reads Principled BSDF!
    # Even better: use Principled BSDF with Emission Color = Cel Result & Base Color = Albedo (Emission Strength = 0.92, Specular = 0.05)
    # Wait: if Base Color = Albedo AND Emission = Cel Result (Strength = 1.0, Base Color darkened or Mix Shader?),
    # in Phase 6 export we swap cleanly to standard Principled/MToon10 textures (zero shader loss!) while Blender Look-Dev renders pure HoYoverse cel!
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    t_alb = nt.nodes.new("ShaderNodeTexImage"); t_alb.image = im_face_alb
    t_sdf = nt.nodes.new("ShaderNodeTexImage"); t_sdf.image = im_face_sdf; t_sdf.extension = "EXTEND"
    sep_sdf = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_sdf.outputs["Color"], sep_sdf.inputs["Color"])

    g_sun = nt.nodes.new("ShaderNodeGroup"); g_sun.node_tree = sun_grp
    sep_sun = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(g_sun.outputs["SunDir"], sep_sun.inputs["Vector"])

    # Horizontal XZ light direction in Blender (X, Y) since character faces -Y:
    # forward = (0, -1, 0) -> dot(L_xy, fwd) = -L.y / len(L_xy)
    # right   = (1,  0, 0) -> dot(L_xy, right) = L.x
    comb_xy = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep_sun.outputs["X"], comb_xy.inputs["X"])
    nt.links.new(sep_sun.outputs["Y"], comb_xy.inputs["Y"])
    norm_xy = nt.nodes.new("ShaderNodeVectorMath"); norm_xy.operation = "NORMALIZE"
    nt.links.new(comb_xy.outputs["Vector"], norm_xy.inputs[0])
    sep_nxy = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(norm_xy.outputs["Vector"], sep_nxy.inputs["Vector"])

    # Select SDF channel: if L.x >= 0 (light from char left +X), use SDF.G (flipped); else SDF.R!
    gt_x = nt.nodes.new("ShaderNodeMath"); gt_x.operation = "GREATER_THAN"; gt_x.inputs[1].default_value = 0.0
    nt.links.new(sep_nxy.outputs["X"], gt_x.inputs[0])
    mix_sdf = nt.nodes.new("ShaderNodeMix"); mix_sdf.data_type = "FLOAT"
    nt.links.new(gt_x.outputs["Value"], mix_sdf.inputs["Factor"])
    nt.links.new(sep_sdf.outputs["Red"], mix_sdf.inputs["A"])
    nt.links.new(sep_sdf.outputs["Green"], mix_sdf.inputs["B"])

    # Threshold = 0.5 * (1.0 + L_norm.y)  (0.0 when light directly in front L.y=-1 -> all lit; 0.5 at 90° -> half lit; 1.0 at 180° back -> all shadow!)
    add1 = nt.nodes.new("ShaderNodeMath"); add1.operation = "ADD"; add1.inputs[1].default_value = 1.0
    nt.links.new(sep_nxy.outputs["Y"], add1.inputs[0])
    thresh = nt.nodes.new("ShaderNodeMath"); thresh.operation = "MULTIPLY"; thresh.inputs[1].default_value = 0.5
    nt.links.new(add1.outputs["Value"], thresh.inputs[0])

    # lit_factor = smoothstep(thresh - 0.025, thresh + 0.025, sdf_val) -> compute diff = sdf_val - thresh -> MapRange(-0.028, +0.028 -> 0..1)
    diff = nt.nodes.new("ShaderNodeMath"); diff.operation = "SUBTRACT"
    nt.links.new(mix_sdf.outputs["Result"], diff.inputs[0])
    nt.links.new(thresh.outputs["Value"], diff.inputs[1])

    mr_lit = nt.nodes.new("ShaderNodeMapRange"); mr_lit.clamp = True; mr_lit.interpolation_type = "SMOOTHSTEP"
    mr_lit.inputs["From Min"].default_value = -0.028
    mr_lit.inputs["From Max"].default_value = 0.028
    nt.links.new(diff.outputs["Value"], mr_lit.inputs["Value"])

    # Keep sclera/lashes strip always lit (where SDF.B == 0 -> lit = 1.0)
    lit_final = nt.nodes.new("ShaderNodeMix"); lit_final.data_type = "FLOAT"
    nt.links.new(sep_sdf.outputs["Blue"], lit_final.inputs["Factor"])
    lit_final.inputs["A"].default_value = 1.0
    nt.links.new(mr_lit.outputs["Result"], lit_final.inputs["B"])

    # Shadow color = Albedo * warm peachy-rose anime shadow tint (#E4B4B8) + rosy fake-SSS terminator band!
    sh_mul = nt.nodes.new("ShaderNodeMix"); sh_mul.data_type = "RGBA"; sh_mul.blend_type = "MULTIPLY"; sh_mul.inputs["Factor"].default_value = 1.0
    nt.links.new(t_alb.outputs["Color"], sh_mul.inputs["A"])
    sh_mul.inputs["B"].default_value = (0.86, 0.72, 0.74, 1.0)

    # Warm rosy SSS terminator pulse right at diff in [-0.045..+0.045]
    abs_d = nt.nodes.new("ShaderNodeMath"); abs_d.operation = "ABSOLUTE"
    nt.links.new(diff.outputs["Value"], abs_d.inputs[0])
    mr_sss = nt.nodes.new("ShaderNodeMapRange"); mr_sss.clamp = True; mr_sss.interpolation_type = "SMOOTHSTEP"
    mr_sss.inputs["From Min"].default_value = 0.055; mr_sss.inputs["From Max"].default_value = 0.0
    nt.links.new(abs_d.outputs["Value"], mr_sss.inputs["Value"])
    sss_f = nt.nodes.new("ShaderNodeMath"); sss_f.operation = "MULTIPLY"; sss_f.inputs[1].default_value = 0.22
    nt.links.new(mr_sss.outputs["Result"], sss_f.inputs[0])
    sss_mask = nt.nodes.new("ShaderNodeMath"); sss_mask.operation = "MULTIPLY"
    nt.links.new(sss_f.outputs["Value"], sss_mask.inputs[0])
    nt.links.new(sep_sdf.outputs["Blue"], sss_mask.inputs[1])

    mix_cel = nt.nodes.new("ShaderNodeMix"); mix_cel.data_type = "RGBA"
    nt.links.new(lit_final.outputs["Result"], mix_cel.inputs["Factor"])
    nt.links.new(sh_mul.outputs["Result"], mix_cel.inputs["A"])
    nt.links.new(t_alb.outputs["Color"], mix_cel.inputs["B"])

    mix_sss = nt.nodes.new("ShaderNodeMix"); mix_sss.data_type = "RGBA"
    nt.links.new(sss_mask.outputs["Value"], mix_sss.inputs["Factor"])
    nt.links.new(mix_cel.outputs["Result"], mix_sss.inputs["A"])
    mix_sss.inputs["B"].default_value = (0.88, 0.42, 0.42, 1.0)  # warm rosy fake-SSS terminator!

    nt.links.new(mix_sss.outputs["Result"], em.inputs["Color"])


def build_cel_shader(mat, alb_img, ilm_img=None, shadow_tint=(0.68, 0.56, 0.80), rim_col=(0.86, 0.76, 1.0), rim_strength=0.22,
                     is_hair=False, is_body=False, is_gem_metal=False, spec_boost=0.25):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])

    t_alb = nt.nodes.new("ShaderNodeTexImage"); t_alb.image = alb_img
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    g_sun = nt.nodes.new("ShaderNodeGroup"); g_sun.node_tree = sun_grp

    # N dot L cel step
    dot_nl = nt.nodes.new("ShaderNodeVectorMath"); dot_nl.operation = "DOT_PRODUCT"
    nt.links.new(geom.outputs["Normal"], dot_nl.inputs[0])
    nt.links.new(g_sun.outputs["SunDir"], dot_nl.inputs[1])

    mr_cel = nt.nodes.new("ShaderNodeMapRange"); mr_cel.clamp = True; mr_cel.interpolation_type = "SMOOTHSTEP"
    mr_cel.inputs["From Min"].default_value = -0.05
    mr_cel.inputs["From Max"].default_value = 0.14
    nt.links.new(dot_nl.outputs["Value"], mr_cel.inputs["Value"])

    # Shadow color = Albedo * shadow_tint
    sh_mul = nt.nodes.new("ShaderNodeMix"); sh_mul.data_type = "RGBA"; sh_mul.blend_type = "MULTIPLY"; sh_mul.inputs["Factor"].default_value = 1.0
    nt.links.new(t_alb.outputs["Color"], sh_mul.inputs["A"])
    sh_mul.inputs["B"].default_value = (*shadow_tint, 1.0)

    cel_col = nt.nodes.new("ShaderNodeMix"); cel_col.data_type = "RGBA"
    nt.links.new(mr_cel.outputs["Result"], cel_col.inputs["Factor"])
    nt.links.new(sh_mul.outputs["Result"], cel_col.inputs["A"])
    nt.links.new(t_alb.outputs["Color"], cel_col.inputs["B"])
    cur_sock = cel_col.outputs["Result"]

    # Opaque Fresnel-Shaded Sheer Dark Stockings on Mat_Body_Skin!
    if is_body:
        # Fresnel rim darkens dark stocking areas (where Albedo luminance < 0.35) toward deep charcoal-purple at grazing angles!
        lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.42
        bw = nt.nodes.new("ShaderNodeRGBToBW")
        nt.links.new(t_alb.outputs["Color"], bw.inputs["Color"])
        is_dark = nt.nodes.new("ShaderNodeMapRange"); is_dark.clamp = True
        is_dark.inputs["From Min"].default_value = 0.38; is_dark.inputs["From Max"].default_value = 0.16
        nt.links.new(bw.outputs["Val"], is_dark.inputs["Value"])
        st_fres = nt.nodes.new("ShaderNodeMath"); st_fres.operation = "MULTIPLY"
        nt.links.new(lw.outputs["Facing"], st_fres.inputs[0])
        nt.links.new(is_dark.outputs["Result"], st_fres.inputs[1])
        # Center of stocking warms slightly (skin showing through nylon!), edges darken cleanly!
        mix_st = nt.nodes.new("ShaderNodeMix"); mix_st.data_type = "RGBA"
        nt.links.new(st_fres.outputs["Value"], mix_st.inputs["Factor"])
        nt.links.new(cur_sock, mix_st.inputs["A"])
        mix_st.inputs["B"].default_value = (0.04, 0.025, 0.055, 1.0)
        cur_sock = mix_st.outputs["Result"]

    # Hair Anisotropic "Angel-Ring" Crown Specular Highlight driven by Hair_Shift.png!
    if is_hair:
        uv_n = nt.nodes.new("ShaderNodeUVMap")
        sep_uv = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(uv_n.outputs["UV"], sep_uv.inputs["Vector"])
        t_shf = nt.nodes.new("ShaderNodeTexImage"); t_shf.image = im_hair_shf
        # Shift V by (Hair_Shift - 0.5) * 0.12 and evaluate tight band around V = 0.28 + view-Z tilt!
        shf_c = nt.nodes.new("ShaderNodeMath"); shf_c.operation = "SUBTRACT"; shf_c.inputs[1].default_value = 0.5
        nt.links.new(t_shf.outputs["Color"], shf_c.inputs[0])
        shf_s = nt.nodes.new("ShaderNodeMath"); shf_s.operation = "MULTIPLY"; shf_s.inputs[1].default_value = 0.12
        nt.links.new(shf_c.outputs["Value"], shf_s.inputs[0])
        v_mod = nt.nodes.new("ShaderNodeMath"); v_mod.operation = "ADD"
        nt.links.new(sep_uv.outputs["Y"], v_mod.inputs[0])
        nt.links.new(shf_s.outputs["Value"], v_mod.inputs[1])
        v_dist = nt.nodes.new("ShaderNodeMath"); v_dist.operation = "SUBTRACT"; v_dist.inputs[1].default_value = 0.29
        nt.links.new(v_mod.outputs["Value"], v_dist.inputs[0])
        v_abs = nt.nodes.new("ShaderNodeMath"); v_abs.operation = "ABSOLUTE"
        nt.links.new(v_dist.outputs["Value"], v_abs.inputs[0])
        ring_m = nt.nodes.new("ShaderNodeMapRange"); ring_m.clamp = True; ring_m.interpolation_type = "SMOOTHSTEP"
        ring_m.inputs["From Min"].default_value = 0.065; ring_m.inputs["From Max"].default_value = 0.012
        nt.links.new(v_abs.outputs["Value"], ring_m.inputs["Value"])
        ring_lit = nt.nodes.new("ShaderNodeMath"); ring_lit.operation = "MULTIPLY"
        nt.links.new(ring_m.outputs["Result"], ring_lit.inputs[0])
        nt.links.new(mr_cel.outputs["Result"], ring_lit.inputs[1])
        ring_str = nt.nodes.new("ShaderNodeMath"); ring_str.operation = "MULTIPLY"; ring_str.inputs[1].default_value = 0.52
        nt.links.new(ring_lit.outputs["Value"], ring_str.inputs[0])
        add_ring = nt.nodes.new("ShaderNodeMix"); add_ring.data_type = "RGBA"; add_ring.blend_type = "ADD"
        nt.links.new(ring_str.outputs["Value"], add_ring.inputs["Factor"])
        nt.links.new(cur_sock, add_ring.inputs["A"])
        add_ring.inputs["B"].default_value = (0.94, 0.88, 1.0, 1.0)
        cur_sock = add_ring.outputs["Result"]

    # Crisp Anime Specular Highlight (driven by Blinn-Phong half-vector & ILM.R!)
    if ilm_img is not None:
        t_ilm = nt.nodes.new("ShaderNodeTexImage"); t_ilm.image = ilm_img
        sep_ilm = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t_ilm.outputs["Color"], sep_ilm.inputs["Color"])

        half_v = nt.nodes.new("ShaderNodeVectorMath"); half_v.operation = "ADD"
        nt.links.new(g_sun.outputs["SunDir"], half_v.inputs[0])
        nt.links.new(geom.outputs["Incoming"], half_v.inputs[1])
        half_n = nt.nodes.new("ShaderNodeVectorMath"); half_n.operation = "NORMALIZE"
        nt.links.new(half_v.outputs["Vector"], half_n.inputs[0])
        ndoth = nt.nodes.new("ShaderNodeVectorMath"); ndoth.operation = "DOT_PRODUCT"
        nt.links.new(geom.outputs["Normal"], ndoth.inputs[0])
        nt.links.new(half_n.outputs["Vector"], ndoth.inputs[1])
        spec_step = nt.nodes.new("ShaderNodeMapRange"); spec_step.clamp = True; spec_step.interpolation_type = "SMOOTHSTEP"
        spec_step.inputs["From Min"].default_value = 0.84 if not is_gem_metal else 0.72
        spec_step.inputs["From Max"].default_value = 0.94 if not is_gem_metal else 0.86
        nt.links.new(ndoth.outputs["Value"], spec_step.inputs["Value"])
        spec_m = nt.nodes.new("ShaderNodeMath"); spec_m.operation = "MULTIPLY"
        nt.links.new(spec_step.outputs["Result"], spec_m.inputs[0])
        nt.links.new(sep_ilm.outputs["Red"], spec_m.inputs[1])
        spec_f = nt.nodes.new("ShaderNodeMath"); spec_f.operation = "MULTIPLY"; spec_f.inputs[1].default_value = spec_boost
        nt.links.new(spec_m.outputs["Value"], spec_f.inputs[0])

        add_sp = nt.nodes.new("ShaderNodeMix"); add_sp.data_type = "RGBA"; add_sp.blend_type = "ADD"
        nt.links.new(spec_f.outputs["Value"], add_sp.inputs["Factor"])
        nt.links.new(cur_sock, add_sp.inputs["A"])
        add_sp.inputs["B"].default_value = (0.95, 0.90, 1.0, 1.0)
        cur_sock = add_sp.outputs["Result"]

        # Selective luminous amethyst glow on Mat_Gems_Metal (ILM.A > 0.8!)
        if is_gem_metal:
            glow_m = nt.nodes.new("ShaderNodeMapRange"); glow_m.clamp = True
            glow_m.inputs["From Min"].default_value = 0.75; glow_m.inputs["From Max"].default_value = 0.95
            nt.links.new(t_ilm.outputs["Alpha"], glow_m.inputs["Value"])
            add_gl = nt.nodes.new("ShaderNodeMix"); add_gl.data_type = "RGBA"; add_gl.blend_type = "ADD"
            nt.links.new(glow_m.outputs["Result"], add_gl.inputs["Factor"])
            nt.links.new(cur_sock, add_gl.inputs["A"])
            add_gl.inputs["B"].default_value = (0.35, 0.14, 0.65, 1.0)
            cur_sock = add_gl.outputs["Result"]

    # Subtle Anime Fresnel Rim Separation
    lw2 = nt.nodes.new("ShaderNodeLayerWeight"); lw2.inputs["Blend"].default_value = 0.22
    rm_s = nt.nodes.new("ShaderNodeMapRange"); rm_s.clamp = True; rm_s.interpolation_type = "SMOOTHSTEP"
    rm_s.inputs["From Min"].default_value = 0.55; rm_s.inputs["From Max"].default_value = 0.92
    nt.links.new(lw2.outputs["Facing"], rm_s.inputs["Value"])
    rm_mul = nt.nodes.new("ShaderNodeMath"); rm_mul.operation = "MULTIPLY"; rm_mul.inputs[1].default_value = rim_strength
    nt.links.new(rm_s.outputs["Result"], rm_mul.inputs[0])
    add_rm = nt.nodes.new("ShaderNodeMix"); add_rm.data_type = "RGBA"; add_rm.blend_type = "ADD"
    nt.links.new(rm_mul.outputs["Value"], add_rm.inputs["Factor"])
    nt.links.new(cur_sock, add_rm.inputs["A"])
    add_rm.inputs["B"].default_value = (*rim_col, 1.0)
    cur_sock = add_rm.outputs["Result"]

    nt.links.new(cur_sock, em.inputs["Color"])


# Build all 8 canonical materials!
build_face_sdf_shader(bpy.data.materials["Mat_Face"])
build_cel_shader(bpy.data.materials["Mat_Eyes_Iris"], im_eye_alb, shadow_tint=(0.90, 0.85, 0.96), rim_strength=0.10, spec_boost=0.0)
build_cel_shader(bpy.data.materials["Mat_Eyebrows"], im_brow_alb, shadow_tint=(0.82, 0.72, 0.92), rim_strength=0.05)
build_cel_shader(bpy.data.materials["Mat_Hair"], im_hair_alb, im_hair_ilm, shadow_tint=(0.64, 0.50, 0.82), rim_col=(0.92, 0.82, 1.0), rim_strength=0.28, is_hair=True, spec_boost=0.22)
build_cel_shader(bpy.data.materials["Mat_Body_Skin"], im_body_alb, im_body_ilm, shadow_tint=(0.86, 0.72, 0.74), rim_col=(1.0, 0.90, 0.92), rim_strength=0.14, is_body=True, spec_boost=0.16)
build_cel_shader(bpy.data.materials["Mat_Outfit"], im_out_alb, im_out_ilm, shadow_tint=(0.62, 0.54, 0.74), rim_col=(0.74, 0.58, 0.96), rim_strength=0.30, spec_boost=0.38)
build_cel_shader(bpy.data.materials["Mat_Gems_Metal"], im_gm_alb, im_gm_ilm, shadow_tint=(0.68, 0.62, 0.84), rim_col=(0.95, 0.86, 1.0), rim_strength=0.35, is_gem_metal=True, spec_boost=0.65)

# Mat_Eyes_Cornea: glossy transparent specular shell (real glass parallax over iris!)
m_cor = bpy.data.materials["Mat_Eyes_Cornea"]
nt_c = m_cor.node_tree; nt_c.nodes.clear()
out_c = nt_c.nodes.new("ShaderNodeOutputMaterial")
bsdf_c = nt_c.nodes.new("ShaderNodeBsdfPrincipled")
bsdf_c.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
bsdf_c.inputs["Roughness"].default_value = 0.03
bsdf_c.inputs["Alpha"].default_value = 0.08
bsdf_c.inputs["Coat Weight"].default_value = 1.0
nt_c.links.new(bsdf_c.outputs["BSDF"], out_c.inputs["Surface"])

# Verify strictly <= 8 character materials (excluding preview-only outline material!)
char_objs = [body, head, iris, cornea, brows, mouth, hair, bustier, skirt, armstraps, boots, jacket]
char_mats = sorted({m.name for o in char_objs for m in o.data.materials if m})
print(f"VERIFIED CHARACTER MATERIALS ({len(char_mats)}): {char_mats}")
assert len(char_mats) == 8

# Set default sun angle (25° studio front-key) & save immutable blender/03_lookdev.blend in T-Pose Rest!
set_sun_azimuth_deg(25.0)
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
jacket.hide_viewport = False; jacket.hide_render = False
armstraps.hide_viewport = True; armstraps.hide_render = True
bpy.context.view_layer.update()

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved immutable milestone: {OUT_BLEND}")

# ==============================================================================
# 4. RENDER GATE 4 VERIFICATION SHEETS!
# ==============================================================================
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"  # Crisp anime cel color fidelity (no AgX desaturation!)
scene.view_settings.exposure = 0.0

world = bpy.data.worlds.new("AnimeGalleryWorld")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.94, 0.94, 0.96, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

cam_d = bpy.data.cameras.new("G4Cam")
cam_d.type = "ORTHO"
cam = bpy.data.objects.new("G4Cam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam

# Activate Ref_APose for look-dev turnaround!
act_apose = bpy.data.actions["Ref_APose"]
arm.animation_data_create()
arm.animation_data.action = act_apose
arm.animation_data.action_slot = act_apose.slots[0]
scene.frame_set(1)
bpy.context.view_layer.update()

# --- Sheet 4A: 8-Angle Rotating 360° Sun Sweep across Yulya's Face (0° to 315°!) ---
scene.render.resolution_x = 512
scene.render.resolution_y = 512
cam_d.ortho_scale = 0.42
cam.location = (0.0, -1.5, 1.54)
cam.rotation_euler = (math.radians(90), 0, 0)
jacket.hide_render = True
armstraps.hide_render = False
for deg in (0, 45, 90, 135, 180, 225, 270, 315):
    set_sun_azimuth_deg(deg)
    scene.render.filepath = str(TMP_SDF / f"sun_{deg:03d}.png")
    bpy.ops.render.render(write_still=True)

# --- Sheet 4B: 8-Angle Cel-Shaded Look-Dev Turnaround + Macro Close-Ups! ---
set_sun_azimuth_deg(25.0)
scene.render.resolution_x = 768
scene.render.resolution_y = 1024

def shoot_ld(fname, loc, rot, scale=1.92):
    cam_d.ortho_scale = scale
    cam.location = loc
    cam.rotation_euler = rot
    scene.render.filepath = str(TMP_LD / fname)
    bpy.ops.render.render(write_still=True)

# Jacket-ON (4 views)
jacket.hide_render = False; armstraps.hide_render = True
shoot_ld("on_front.png", (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92)
shoot_ld("on_3q.png",    (-1.8, -2.4, 0.88), (math.radians(90), 0, math.radians(-36)), 1.92)
shoot_ld("on_side.png",  (-3.0, 0.0, 0.88), (math.radians(90), 0, math.radians(-90)), 1.92)
shoot_ld("on_back.png",  (0.0, 3.0, 0.88), (math.radians(90), 0, math.radians(180)), 1.92)

# Jacket-OFF (Front + Back)
jacket.hide_render = True; armstraps.hide_render = False
shoot_ld("off_front.png", (0.0, -3.0, 0.88), (math.radians(90), 0, 0), 1.92)
shoot_ld("off_back.png",  (0.0, 3.0, 0.88), (math.radians(90), 0, math.radians(180)), 1.92)

# Macro 1: Face + Eyes + Blush Hatching + Crimson Eyeliner + Choker + Heart Gem
shoot_ld("macro_face_harness.png", (0.0, -1.8, 1.44), (math.radians(90), 0, 0), 0.56)

# Macro 2: Jacket-ON Upper Body + Plaid Skirt + Sleeve Patches + Boots
jacket.hide_render = False; armstraps.hide_render = True
shoot_ld("macro_jacket_plaid.png", (-0.55, -2.2, 1.12), (math.radians(90), 0, math.radians(-14)), 0.96)

print("Gate 4 renders complete!")
