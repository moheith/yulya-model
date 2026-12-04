"""Check whether VRM1_Constraint_Twist_Sample.vrm has a complete anatomical Body_00_SKIN (no missing torso/feet/legs holes)."""
import bpy
from pathlib import Path

p = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\blender\base_refs\VRM1_Constraint_Twist_Sample.vrm")
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
bpy.ops.import_scene.vrm(filepath=str(p))

body = bpy.data.objects["Body"]
face = bpy.data.objects["Face"]
hair = bpy.data.objects["Hair"]
arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]

# Remove Hair
bpy.data.objects.remove(hair, do_unlink=True)

# Keep only Body_00_SKIN on Body
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
skin_idx = [i for i, m in enumerate(body.data.materials) if m and "SKIN" in m.name][0]
for poly in body.data.polygons:
    poly.select = (poly.material_index != skin_idx)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.delete(type="FACE")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.tris_convert_to_quads(face_threshold=0.7, shape_threshold=0.7, uvs=True)
bpy.ops.object.mode_set(mode="OBJECT")

# Report bounding box and quad ratio of Body_00_SKIN
zs = [v.co.z for v in body.data.vertices]
xs = [v.co.x for v in body.data.vertices]
ys = [v.co.y for v in body.data.vertices]
quads = sum(1 for poly in body.data.polygons if len(poly.vertices) == 4)
tris = sum(1 for poly in body.data.polygons if len(poly.vertices) == 3)
print(f"Body_00_SKIN bounds: X=[{min(xs):.4f},{max(xs):.4f}], Y=[{min(ys):.4f},{max(ys):.4f}], Z=[{min(zs):.4f},{max(zs):.4f}]")
print(f"Body_00_SKIN topology after tris->quads: {len(body.data.polygons)} polys ({quads} quads, {tris} tris)")

# Check Face bounds & materials
fzs = [v.co.z for v in face.data.vertices]
print(f"Face bounds Z: [{min(fzs):.4f}, {max(fzs):.4f}]")
print("Armature bones (humanoid):", [b.name for b in arm.data.bones if "J_Bip" in b.name][:25])
print("Armature VRM1 constraints attrs:", [a for a in dir(arm.data.vrm_addon_extension.node_constraint1) if not a.startswith("_")])
# Also check actual Blender bone constraints on twist bones!
twist_constraints = [(pb.name, [(c.type, c.subtarget) for c in pb.constraints]) for pb in arm.pose.bones if pb.constraints]
print("Pose bone constraints count:", len(twist_constraints), twist_constraints[:10])

# Quick Workbench/EEVEE front+back render to inspect Body_00_SKIN completeness
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1024
scene.render.resolution_y = 1024
world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.88, 1.0)
world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 1.85
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
cam.location = (0.0, -3.0, 0.82)
cam.rotation_euler = (1.5708, 0.0, 0.0)

light_data = bpy.data.lights.new("Sun", type="SUN")
light_data.energy = 2.0
light = bpy.data.objects.new("Sun", light_data)
scene.collection.objects.link(light)
light.rotation_euler = (0.6, 0.2, 0.4)

out = r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\qa_renders\diag_vrm1_skin_front.png"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)

cam.location = (0.0, 3.0, 0.82)
cam.rotation_euler = (1.5708, 0.0, 3.14159)
out_b = r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\qa_renders\diag_vrm1_skin_back.png"
scene.render.filepath = out_b
bpy.ops.render.render(write_still=True)
print("Rendered front/back skin check.")
