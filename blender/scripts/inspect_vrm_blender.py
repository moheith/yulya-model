"""Inspect candidate VRM base meshes in Blender 5.2 (topology, materials, shape keys, bones)."""
import bpy
from pathlib import Path

base_dir = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\blender\base_refs")
for fname in ["VRM1_Constraint_Twist_Sample.vrm", "Vivi.vrm", "AvatarSample_A.vrm"]:
    p = base_dir / fname
    if not p.exists():
        print("MISSING:", p)
        continue
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for a in list(bpy.data.armatures):
        bpy.data.armatures.remove(a)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    bpy.ops.import_scene.vrm(filepath=str(p))
    print("========================================")
    print("FILE:", fname)
    for o in bpy.data.objects:
        if o.type == "MESH":
            mats = [m.name if m else "None" for m in o.data.materials]
            sk = len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0
            tris = sum(max(0, len(poly.vertices) - 2) for poly in o.data.polygons)
            quads = sum(1 for poly in o.data.polygons if len(poly.vertices) == 4)
            print(f"  MESH {o.name}: verts={len(o.data.vertices)}, polys={len(o.data.polygons)}, quads={quads}, tris={tris}, sk={sk}")
            counts = {}
            for poly in o.data.polygons:
                mn = mats[poly.material_index] if poly.material_index < len(mats) else str(poly.material_index)
                counts[mn] = counts.get(mn, 0) + 1
            print("    polys_by_mat:", counts)
            if sk > 0:
                names = [k.name for k in o.data.shape_keys.key_blocks]
                print("    sk_sample:", names[:15], "...", names[-10:])
        elif o.type == "ARMATURE":
            bones = [b.name for b in o.data.bones]
            twists = [b for b in bones if any(w in b.lower() for w in ("twist", "roll", "sub"))]
            print(f"  ARMATURE {o.name}: {len(bones)} bones, twists={twists[:15]}")
            ext = o.data.vrm_addon_extension
            print(f"    vrm_spec_version={ext.spec_version}")
