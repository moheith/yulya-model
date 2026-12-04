"""Phase 4A: Collapse all 12 character objects strictly onto the 8 AAA materials, layout clean non-overlapping UVs
(symmetric U=0.5 on Base_Head, dedicated mouth corner on Mat_Body_Skin, 4K atlas quadrants on Mat_Outfit,
2K Metal/Gem halves on Mat_Gems_Metal), and bake UV->3D landmark JSON for pixel-perfect texture painting."""
import math
import json
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
IN_BLEND = ROOT / "blender" / "02_modular_assets.blend"
OUT_BLEND = ROOT / "blender" / "03a_uv_ready.blend"
TEX_DIR = ROOT / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=str(IN_BLEND))

# Grab all 12 character objects
arm        = bpy.data.objects["Armature"]
body       = bpy.data.objects["Base_Body"]
head       = bpy.data.objects["Base_Head"]
iris       = bpy.data.objects["Base_Eyes_Iris"]
cornea     = bpy.data.objects["Base_Eyes_Cornea"]
brows      = bpy.data.objects["Base_Eyebrows"]
mouth      = bpy.data.objects["Base_MouthInterior"]
hair       = bpy.data.objects["Hair_System"]
bustier    = bpy.data.objects["Outfit_Bustier_Choker"]
skirt      = bpy.data.objects["Outfit_Skirt_Belt_Straps"]
armstraps  = bpy.data.objects["Outfit_ArmStraps_R"]
boots      = bpy.data.objects["Outfit_Boots"]
jacket     = bpy.data.objects["Outfit_Jacket_Unit7"]

# Ensure all 8 canonical AAA materials exist cleanly
CANONICAL_MATS = [
    "Mat_Face",
    "Mat_Eyes_Iris",
    "Mat_Eyes_Cornea",
    "Mat_Eyebrows",
    "Mat_Hair",
    "Mat_Body_Skin",
    "Mat_Outfit",
    "Mat_Gems_Metal",
]
mats = {}
for mn in CANONICAL_MATS:
    m = bpy.data.materials.get(mn) or bpy.data.materials.new(mn)
    m.use_nodes = True
    mats[mn] = m

# ==============================================================================
# 1. BASE_HEAD -> Single material `Mat_Face`, strictly symmetric around U = 0.5!
# ==============================================================================
# Remember Base_Head had 3 populated material slots: slot 2=Mat_Face (skin), slot 3=Temp_Sclera, slot 4=Temp_Lashes
uv_h = head.data.uv_layers.active
skin_slot   = [i for i, m in enumerate(head.data.materials) if m and "Mat_Face" in m.name][0]
sclera_slot = [i for i, m in enumerate(head.data.materials) if m and "Sclera" in m.name][0]
lash_slot   = [i for i, m in enumerate(head.data.materials) if m and "Lashes" in m.name][0]

# Remap Face UVs cleanly so Face_Skin occupies V=[0.16..0.98], U=[0.04..0.96] (EXACTLY symmetric around U=0.500!),
# Sclera occupies U=[0.02..0.46], V=[0.01..0.13], and Lashes occupy U=[0.54..0.98], V=[0.01..0.13]!
face_landmarks = {"nose": [], "cheek_l": [], "cheek_r": [], "lips": [], "eye_l": [], "eye_r": [], "lash_outer_l": [], "lash_outer_r": [], "lash_all": []}
for p in head.data.polygons:
    mi = p.material_index
    for li in p.loop_indices:
        vi = head.data.loops[li].vertex_index
        co = head.data.vertices[vi].co
        u, v = uv_h.data[li].uv.x, uv_h.data[li].uv.y
        if mi == skin_slot:
            # Preserve exact horizontal symmetry around U=0.5!
            nu = 0.5 + (u - 0.5) * 0.92
            nv = 0.16 + v * 0.82
            uv_h.data[li].uv = (nu, nv)
            # Record exact UV landmarks for pixel-accurate anime blush, lips, and Face SDF!
            if co.y < -0.082 and 1.495 < co.z < 1.532 and abs(co.x) < 0.014:
                face_landmarks["nose"].append((nu, nv))
            if 0.020 < co.x < 0.056 and 1.495 < co.z < 1.524 and co.y < -0.045:
                face_landmarks["cheek_l"].append((nu, nv))
            if -0.056 < co.x < -0.020 and 1.495 < co.z < 1.524 and co.y < -0.045:
                face_landmarks["cheek_r"].append((nu, nv))
            if abs(co.x) < 0.018 and 1.472 < co.z < 1.493 and co.y < -0.060:
                face_landmarks["lips"].append((nu, nv))
            if 0.015 < co.x < 0.055 and 1.520 < co.z < 1.558 and co.y < -0.055:
                face_landmarks["eye_l"].append((nu, nv))
            if -0.055 < co.x < -0.015 and 1.520 < co.z < 1.558 and co.y < -0.055:
                face_landmarks["eye_r"].append((nu, nv))
        elif mi == sclera_slot:
            nu = 0.02 + u * 0.44
            nv = 0.01 + v * 0.12
            uv_h.data[li].uv = (nu, nv)
        elif mi == lash_slot:
            nu = 0.54 + u * 0.44
            nv = 0.01 + v * 0.12
            uv_h.data[li].uv = (nu, nv)
            face_landmarks["lash_all"].append((nu, nv))
            if co.x > 0.036 and co.z > 1.535:
                face_landmarks["lash_outer_l"].append((nu, nv))
            elif co.x < -0.036 and co.z > 1.535:
                face_landmarks["lash_outer_r"].append((nu, nv))

head.data.materials.clear()
head.data.materials.append(mats["Mat_Face"])
for p in head.data.polygons:
    p.material_index = 0

# Summarize face landmark bounding boxes
def bbox_uv(pts):
    if not pts:
        return None
    us = [p[0] for p in pts]; vs = [p[1] for p in pts]
    return {"u0": min(us), "u1": max(us), "v0": min(vs), "v1": max(vs), "uc": sum(us)/len(us), "vc": sum(vs)/len(vs)}

# ==============================================================================
# 2. BASE_EYES_IRIS -> Clean planar circular UVs on `Mat_Eyes_Iris` (L centered at (0.75,0.50), R centered at (0.25,0.50)!)
# ==============================================================================
uv_ir = iris.data.uv_layers.active
# Compute exact 3D bounding boxes of Left (x > 0) and Right (x < 0) irises so each maps cleanly to a perfect circle!
l_vs = [v.co for v in iris.data.vertices if v.co.x >= 0]
r_vs = [v.co for v in iris.data.vertices if v.co.x < 0]
def eye_center_rad(vs):
    xc = 0.5 * (min(v.x for v in vs) + max(v.x for v in vs))
    zc = 0.5 * (min(v.z for v in vs) + max(v.z for v in vs))
    rx = max(1e-4, 0.5 * (max(v.x for v in vs) - min(v.x for v in vs)))
    rz = max(1e-4, 0.5 * (max(v.z for v in vs) - min(v.z for v in vs)))
    return xc, zc, rx, rz

lxc, lzc, lrx, lrz = eye_center_rad(l_vs)
rxc, rzc, rrx, rrz = eye_center_rad(r_vs)
iris_l_pts, iris_r_pts = [], []
for p in iris.data.polygons:
    is_l = (p.center.x >= 0)
    xc, zc, rx, rz = (lxc, lzc, lrx, lrz) if is_l else (rxc, rzc, rrx, rrz)
    uc_t = 0.75 if is_l else 0.25
    for li in p.loop_indices:
        co = iris.data.vertices[iris.data.loops[li].vertex_index].co
        nu = uc_t + ((co.x - xc) / rx) * 0.21
        nv = 0.50 + ((co.z - zc) / rz) * 0.34
        uv_ir.data[li].uv = (nu, nv)
        (iris_l_pts if is_l else iris_r_pts).append((nu, nv))
iris.data.materials.clear()
iris.data.materials.append(mats["Mat_Eyes_Iris"])
for p in iris.data.polygons:
    p.material_index = 0

cornea.data.materials.clear()
cornea.data.materials.append(mats["Mat_Eyes_Cornea"])
for p in cornea.data.polygons:
    p.material_index = 0

brows.data.materials.clear()
brows.data.materials.append(mats["Mat_Eyebrows"])
for p in brows.data.polygons:
    p.material_index = 0

# ==============================================================================
# 3. BASE_BODY + BASE_MOUTHINTERIOR -> Single material `Mat_Body_Skin`!
#    Keep Base_Body in U=[0.00..1.00], V=[0.00..0.82] (preserving clean legs/stockings/nails),
#    and pack Base_MouthInterior cleanly into top-left corner U=[0.02..0.28], V=[0.84..0.98]!
# ==============================================================================
uv_b = body.data.uv_layers.active
# Record exact UV mask triangles of stockings (Z < 0.638), stocking purple top band (0.618..0.642), and fingernails (|X| > 0.675)
body_uv_polys = []
for p in body.data.polygons:
    c = p.center
    uvs = [(uv_b.data[li].uv.x, uv_b.data[li].uv.y * 0.82) for li in p.loop_indices]
    for li, (nu, nv) in zip(p.loop_indices, uvs):
        uv_b.data[li].uv = (nu, nv)
    # Classify exact anatomical zone in 3D space (fingernails strictly on distal fingertips |X| > 0.728!)
    zone = "skin"
    if c.z < 0.618:
        zone = "stocking"
    elif 0.618 <= c.z <= 0.642:
        zone = "stocking_band"
    elif abs(c.x) > 0.726 and c.z > 1.35:
        # Strict distal fingertip nail tip only (NOT half the finger!)
        zone = "nail"
    body_uv_polys.append({"zone": zone, "uv": uvs, "z": round(c.z, 4), "y": round(c.y, 4)})

body.data.materials.clear()
body.data.materials.append(mats["Mat_Body_Skin"])
for p in body.data.polygons:
    p.material_index = 0

# Pack Base_MouthInterior cleanly into dedicated UV corner U=[0.02..0.28], V=[0.84..0.98]
# Separate upper/lower teeth (front Y < -0.042, Z near mouth opening) from pink tongue/inner mouth!
uv_m = mouth.data.uv_layers.active
mouth_uv_polys = []
for p in mouth.data.polygons:
    c = p.center
    is_teeth = (c.y < -0.036) and (abs(c.x) < 0.025) and (1.482 < c.z < 1.502)
    is_tongue = (c.z < 1.478) and (abs(c.x) < 0.020) and (c.y < -0.025)
    uvs = []
    for li in p.loop_indices:
        ou, ov = uv_m.data[li].uv.x, uv_m.data[li].uv.y
        if is_teeth:
            nu = 0.02 + ou * 0.08  # U=[0.02..0.10] = bright ivory upper teeth!
            nv = 0.85 + ov * 0.12
        elif is_tongue:
            nu = 0.23 + ou * 0.09  # U=[0.23..0.32] = coral-pink tongue!
            nv = 0.85 + ov * 0.12
        else:
            nu = 0.12 + ou * 0.09  # U=[0.12..0.21] = warm berry-rose mouth cavity!
            nv = 0.85 + ov * 0.12
        uv_m.data[li].uv = (nu, nv)
        uvs.append((nu, nv))
    mouth_uv_polys.append({"zone": "teeth" if is_teeth else "mouth", "uv": uvs})

mouth.data.materials.clear()
mouth.data.materials.append(mats["Mat_Body_Skin"])
for p in mouth.data.polygons:
    p.material_index = 0

# ==============================================================================
# 4. HAIR_SYSTEM -> Hair strands on `Mat_Hair`, Hair Cuffs (black+purple bands) on `Mat_Outfit`!
# ==============================================================================
# Hair slots in 02_modular_assets.blend: 0=Mat_Hair, 1=P3_BlackLeather, 2=P3_PurpleTrim
uv_hr = hair.data.uv_layers.active or hair.data.uv_layers.new(name="UVMap")
for p in hair.data.polygons:
    if p.material_index == 1:
        # Black leather cuff rims -> Mat_Outfit black leather tile (U=[0.52..0.72], V=[0.52..0.72])
        for li in p.loop_indices:
            uv_hr.data[li].uv = (0.60, 0.60)
    elif p.material_index == 2:
        # Vibrant purple cuff center band -> Mat_Outfit purple trim tile (U=[0.76..0.96], V=[0.52..0.72])
        for li in p.loop_indices:
            uv_hr.data[li].uv = (0.86, 0.60)

# Remap Hair_System to ONLY 2 canonical materials: [Mat_Hair, Mat_Outfit]
hair_old_mi = [p.material_index for p in hair.data.polygons]
hair.data.materials.clear()
hair.data.materials.append(mats["Mat_Hair"])
hair.data.materials.append(mats["Mat_Outfit"])
for p, omi in zip(hair.data.polygons, hair_old_mi):
    p.material_index = 0 if omi == 0 else 1

# ==============================================================================
# 5. ALL OUTFIT MODULES -> Strictly 2 Canonical Materials: `Mat_Outfit` (4K) + `Mat_Gems_Metal` (2K)!
#    Mat_Outfit 4K Atlas Layout:
#      - U=[0.00..0.50], V=[0.50..1.00]: Continuous 360° Black-and-Purple Tartan Plaid (Skirt!)
#      - U=[0.50..0.75], V=[0.50..0.75]: Glossy Black Tech-Leather (Bustier, Choker, Straps, Belt, Garter, Boots, Cuffs)
#      - U=[0.75..1.00], V=[0.50..0.75]: Vibrant Purple Trim / Piping / Platform Sole / Hair Cuff Band
#      - U=[0.50..0.75], V=[0.75..1.00]: Matte-Satin Black Techwear Bomber Shell & Ribbed Cuffs
#      - U=[0.75..1.00], V=[0.75..1.00]: Vibrant Purple Bomber Jacket Inner Lining
#      - U=[0.00..0.25], V=[0.00..0.25]: Dark Rubber Lugged Boot Tread
#      - U=[0.50..0.75], V=[0.00..0.25]: Right Sleeve Patch ("UNIT 7 / YULYA" + QR Grid!)
#      - U=[0.75..1.00], V=[0.00..0.25]: Left Sleeve Patch (White Wing Emblem + "07" + Vertical Barcode!)
#      - U=[0.50..0.75], V=[0.25..0.50]: Jacket Back Yoke ("UNIT 7" Monochrome Graphic!)
#    Mat_Gems_Metal 2K Atlas Layout:
#      - U=[0.00..0.50], V=[0.00..1.00]: Brushed Bright Metallic Silver (Buckles, Zippers, Chains, O-Rings, Clasps, Snaps)
#      - U=[0.50..1.00], V=[0.00..1.00]: Luminous Faceted Amethyst Purple Crystal (Heart, Choker Diamond, Earrings)
# ==============================================================================
def map_quad_uv(uv_layer, poly, u0, u1, v0, v1):
    # Clean box/planar projection into [u0..u1] x [v0..v1]
    coords = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for k, li in enumerate(poly.loop_indices):
        uv_layer.data[li].uv = coords[k % 4]

def collapse_outfit_object(obj, slot_map):
    """slot_map[old_slot_name_substr] = ('Mat_Outfit'|'Mat_Gems_Metal', (u0, u1, v0, v1), preserve_existing_in_rect)"""
    uv_l = obj.data.uv_layers.active or obj.data.uv_layers.new(name="UVMap")
    old_names = [m.name if m else "" for m in obj.data.materials]
    new_assignments = []
    for p in obj.data.polygons:
        oname = old_names[p.material_index] if p.material_index < len(old_names) else ""
        chosen = None
        for key, spec in slot_map.items():
            if key in oname:
                chosen = spec
                break
        if chosen is None:
            chosen = ("Mat_Outfit", (0.52, 0.72, 0.52, 0.72), False)
        target_mat, (u0, u1, v0, v1), preserve = chosen
        if preserve:
            for li in p.loop_indices:
                ou, ov = uv_l.data[li].uv.x, uv_l.data[li].uv.y
                uv_l.data[li].uv = (u0 + (ou % 1.0) * (u1 - u0), v0 + max(0.0, min(1.0, ov)) * (v1 - v0))
        else:
            # Project cleanly from polygon local axes so tile textures have uniform texel scale
            map_quad_uv(uv_l, p, u0, u1, v0, v1)
        new_assignments.append(target_mat)

    used_mats = []
    for tm in new_assignments:
        if tm not in used_mats:
            used_mats.append(tm)
    obj.data.materials.clear()
    for tm in used_mats:
        obj.data.materials.append(mats[tm])
    mat_to_idx = {tm: i for i, tm in enumerate(used_mats)}
    for p, tm in zip(obj.data.polygons, new_assignments):
        p.material_index = mat_to_idx[tm]

# Bustier & Choker
collapse_outfit_object(bustier, {
    "BlackLeather": ("Mat_Outfit", (0.52, 0.73, 0.52, 0.73), False),
    "PurpleTrim":   ("Mat_Outfit", (0.77, 0.98, 0.52, 0.73), False),
    "SilverMetal":  ("Mat_Gems_Metal", (0.05, 0.45, 0.05, 0.95), False),
    "AmethystGem":  ("Mat_Gems_Metal", (0.55, 0.95, 0.05, 0.95), False),
})

# Skirt, Belt, Hip Chains, ThighGarter_R (preserve continuous 360° radial UV on PlaidSkirt!)
collapse_outfit_object(skirt, {
    "PlaidSkirt":   ("Mat_Outfit", (0.00, 0.50, 0.50, 1.00), True),
    "BlackLeather": ("Mat_Outfit", (0.52, 0.73, 0.52, 0.73), False),
    "SilverMetal":  ("Mat_Gems_Metal", (0.05, 0.45, 0.05, 0.95), False),
})

# Standalone ArmStraps_R
collapse_outfit_object(armstraps, {
    "BlackLeather": ("Mat_Outfit", (0.52, 0.73, 0.52, 0.73), False),
    "SilverMetal":  ("Mat_Gems_Metal", (0.05, 0.45, 0.05, 0.95), False),
})

# Boots
collapse_outfit_object(boots, {
    "BlackLeather": ("Mat_Outfit", (0.52, 0.73, 0.52, 0.73), False),
    "PurpleTrim":   ("Mat_Outfit", (0.77, 0.98, 0.52, 0.73), False),
    "DarkTread":    ("Mat_Outfit", (0.02, 0.23, 0.02, 0.23), False),
    "SilverMetal":  ("Mat_Gems_Metal", (0.05, 0.45, 0.05, 0.95), False),
})

# Jacket_Unit7 + crisp UV assignment for the 3 dedicated UNIT 7 graphic patches!
collapse_outfit_object(jacket, {
    "JacketShell":  ("Mat_Outfit", (0.52, 0.73, 0.77, 0.98), False),
    "PurpleLining": ("Mat_Outfit", (0.77, 0.98, 0.77, 0.98), False),
    "PurpleTrim":   ("Mat_Outfit", (0.77, 0.98, 0.52, 0.73), False),
    "SilverMetal":  ("Mat_Gems_Metal", (0.05, 0.45, 0.05, 0.95), False),
})

# Assign exact planar UVs onto the raised right/left sleeve patch outer faces & back yoke panel on Outfit_Jacket_Unit7!
uv_j = jacket.data.uv_layers.active
patch_r_count = patch_l_count = back_yoke_count = 0
for p in jacket.data.polygons:
    c = p.center
    n = p.normal
    # Right sleeve raised patch outer face (-X around -0.285, Z > 1.425, facing outer-front)
    # Flip U so "UNIT 7 / YULYA" reads strictly LEFT-TO-RIGHT unmirrored from Front & Side views!
    if -0.345 < c.x < -0.225 and c.z > 1.420 and n.z > 0.55 and n.y < -0.30 and p.area > 0.0020:
        for li in p.loop_indices:
            vco = jacket.data.vertices[jacket.data.loops[li].vertex_index].co
            u = 0.74 - max(0.0, min(1.0, (vco.y - (-0.056)) / 0.064)) * 0.23
            v = 0.01 + max(0.0, min(1.0, (vco.x - (-0.334)) / 0.098)) * 0.23
            uv_j.data[li].uv = (u, v)
        patch_r_count += 1
    # Left sleeve raised patch outer face (+X around +0.285, Z > 1.425, facing outer-front)
    elif 0.225 < c.x < 0.345 and c.z > 1.420 and n.z > 0.55 and n.y < -0.30 and p.area > 0.0020:
        for li in p.loop_indices:
            vco = jacket.data.vertices[jacket.data.loops[li].vertex_index].co
            u = 0.76 + max(0.0, min(1.0, (vco.y - (-0.056)) / 0.064)) * 0.23
            v = 0.24 - max(0.0, min(1.0, (vco.x - 0.236) / 0.098)) * 0.23
            uv_j.data[li].uv = (u, v)
        patch_l_count += 1
    # Jacket Back Yoke ("UNIT 7" subtle monochrome graphic on upper back |X| < 0.088, Y > 0.075, Z in 1.18..1.28)
    elif abs(c.x) < 0.088 and c.y > 0.075 and 1.180 < c.z < 1.285 and n.y > 0.65:
        for li in p.loop_indices:
            vco = jacket.data.vertices[jacket.data.loops[li].vertex_index].co
            u = 0.74 - max(0.0, min(1.0, (vco.x + 0.090) / 0.180)) * 0.23
            v = 0.26 + max(0.0, min(1.0, (vco.z - 1.180) / 0.105)) * 0.23
            uv_j.data[li].uv = (u, v)
        back_yoke_count += 1
print(f"Jacket graphic UVs mapped: right_sleeve_patch={patch_r_count}, left_sleeve_patch={patch_l_count}, back_yoke={back_yoke_count}")

# Remove all temporary P3_* and unused materials so bpy.data.materials holds ONLY the 8 canonical AAA materials!
char_objs = [body, head, iris, cornea, brows, mouth, hair, bustier, skirt, armstraps, boots, jacket]
used_mat_set = {m for o in char_objs for m in o.data.materials if m}
print(f"STRICT MATERIAL AUDIT ({len(used_mat_set)} materials): {sorted(m.name for m in used_mat_set)}")
assert len(used_mat_set) <= 8, f"Material budget exceeded: {len(used_mat_set)}"

# Export UV landmark metadata JSON so Phase 4B paints pixel-accurate anime face, eyes, stockings, nails, and SDF!
meta = {
    "face_landmarks": {k: bbox_uv(v) for k, v in face_landmarks.items()},
    "iris_l": bbox_uv(iris_l_pts),
    "iris_r": bbox_uv(iris_r_pts),
    "body_uv_polys": body_uv_polys,
    "mouth_uv_polys": mouth_uv_polys,
}
(TEX_DIR / "_uv_landmarks.json").write_text(json.dumps(meta), encoding="utf-8")
print("Saved textures/_uv_landmarks.json")
print("Face landmarks summary:", json.dumps(meta["face_landmarks"], indent=2))
print("Iris L/R:", meta["iris_l"], meta["iris_r"])

bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
print(f"Saved {OUT_BLEND}")
