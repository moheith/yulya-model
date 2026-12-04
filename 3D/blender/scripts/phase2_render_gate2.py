"""Phase 2 Gate 2: Render 6-angle comparison of downloaded Colab Hunyuan3D-2mv 3D maquettes."""
import math
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
OUT_DIR = ROOT / "colab_jobs" / "outputs"
TMP = ROOT / "qa_renders" / "_tmp_gate2"
TMP.mkdir(parents=True, exist_ok=True)

def setup_studio():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 854
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.1

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.90, 0.90, 0.93, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.45

    def add_l(name, e, loc, rot, col=(1,1,1), sz=1.8):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e; ld.color = col; ld.size = sz
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc; lo.rotation_euler = rot

    add_l("Key", 80.0, (1.8, -2.5, 2.3), (math.radians(62), 0, math.radians(34)), (1.0, 0.96, 0.93))
    add_l("Fill", 35.0, (-2.2, -1.8, 1.4), (math.radians(78), 0, math.radians(-48)), (0.88, 0.93, 1.0))
    add_l("Rim", 70.0, (-0.3, 2.2, 2.0), (math.radians(112), 0, math.radians(-10)), (0.96, 0.90, 1.0))

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 1.88
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam

def render_maquette(glb_name, prefix, tint):
    scene, cam = setup_studio()
    bpy.ops.import_scene.gltf(filepath=str(OUT_DIR / glb_name))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    # Normalize bounding box to 1.70m grounded at Z=0, centered X/Y
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    xs = [p.x for p in pts]; ys = [p.y for p in pts]; zs = [p.z for p in pts]
    h = max(zs) - min(zs)
    sc = 1.70 / max(h, 1e-4)
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    z0 = min(zs)
    root_empty = bpy.data.objects.new("Root", None)
    scene.collection.objects.link(root_empty)
    for o in meshes:
        o.parent = root_empty
    root_empty.scale = (sc, sc, sc)
    root_empty.location = (-cx * sc, -cy * sc, -z0 * sc)
    # Apply clean matte clay shader
    mat = bpy.data.materials.new("Clay")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*tint, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.52
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(mat)
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.shade_smooth()
    bpy.context.view_layer.update()

    views = [
        ("front", (0.0, -3.0, 0.85), (math.radians(90), 0, 0)),
        ("3q",    (-1.8, -2.4, 0.85), (math.radians(90), 0, math.radians(-36))),
        ("back",  (0.0, 3.0, 0.85), (math.radians(90), 0, math.radians(180))),
    ]
    for vn, loc, rot in views:
        cam.location = loc
        cam.rotation_euler = rot
        scene.render.filepath = str(TMP / f"{prefix}_{vn}.png")
        bpy.ops.render.render(write_still=True)

render_maquette("maquette_jacket_on.glb", "on", (0.76, 0.72, 0.86))
render_maquette("maquette_jacket_off.glb", "off", (0.82, 0.74, 0.82))
print("Gate 2 maquette renders complete.")
