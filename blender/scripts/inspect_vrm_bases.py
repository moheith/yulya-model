"""Inspect embedded GLB/VRM JSON metadata (license, spec version, meshes, blendshapes, bones)."""
import json, struct
from pathlib import Path

base_dir = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character\blender\base_refs")
for p in sorted(base_dir.glob("*.vrm")):
    data = p.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    chunk_len, chunk_type = struct.unpack_from("<I4s", data, 12)
    gltf = json.loads(data[20:20+chunk_len].decode("utf-8"))
    ext = gltf.get("extensions", {})
    print(f"=== {p.name} ({len(data)/1e6:.2f} MB) ===")
    if "VRMC_vrm" in ext:
        v = ext["VRMC_vrm"]
        print("  Spec: VRM 1.0", "specVersion:", v.get("specVersion"))
        print("  Meta:", json.dumps(v.get("meta", {}), indent=2, ensure_ascii=False))
        print("  Expressions:", list(v.get("expressions", {}).get("preset", {}).keys()))
    elif "VRM" in ext:
        v = ext["VRM"]
        print("  Spec: VRM 0.x", "exporterVersion:", v.get("exporterVersion"))
        print("  Meta:", json.dumps(v.get("meta", {}), indent=2, ensure_ascii=False))
        groups = [g.get("name") for g in v.get("blendShapeMaster", {}).get("blendShapeGroups", [])]
        print("  BlendShapeGroups:", len(groups), groups[:15])
    meshes = gltf.get("meshes", [])
    print(f"  Meshes ({len(meshes)}):")
    for m in meshes:
        extras = m.get("extras", {})
        targs = extras.get("targetNames", [])
        prims = m.get("primitives", [])
        print(f"    - {m.get('name')}: {len(prims)} prims, {len(targs)} morph targets: {targs[:12]}{'...' if len(targs)>12 else ''}")
