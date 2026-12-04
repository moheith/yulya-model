"""Phase 2 (Tier-2 Fallback A on Colab T4 15.36GB): Generate crisp 3D volume maquettes
for Yulya Jacket-ON and Jacket-OFF using tencent/Hunyuan3D-2mv & Hunyuan3D-2 shape diffusion (pure PyTorch, zero C++ compile!)."""
import os, sys, time, subprocess
from pathlib import Path

t0 = time.time()
print("=== Step 1: Install lightweight shape-only Hunyuan3D-2 deps into uv Python 3.10 venv ===")
venv_dir = Path("/content/venv_hy3d")
if not venv_dir.exists():
    subprocess.run(["uv", "venv", "--python", "3.10", str(venv_dir), "--seed"], check=True)

py = str(venv_dir / "bin" / "python")
pip_cmd = ["uv", "pip", "install", "--python", py, "-q"]

# Install PyTorch CUDA 12.4 (compatible with T4 compute 7.5 + CUDA 13 driver) & Hunyuan3D-2 shape deps
subprocess.run(pip_cmd + [
    "torch==2.5.1", "torchvision==0.20.1",
    "--index-url", "https://download.pytorch.org/whl/cu124"
], check=True)

subprocess.run(pip_cmd + [
    "diffusers==0.31.0", "transformers==4.46.3", "accelerate==1.1.1",
    "einops", "omegaconf", "trimesh", "pymeshlab", "rembg", "onnxruntime",
    "scikit-image", "scipy", "pillow", "huggingface_hub", "timm", "safetensors",
    "pygltflib", "numpy<2"
], check=True)

repo_dir = Path("/content/Hunyuan3D-2")
if not repo_dir.exists():
    subprocess.run(["git", "clone", "--depth", "1", "https://github.com/Tencent-Hunyuan/Hunyuan3D-2.git", str(repo_dir)], check=True)

print(f"Setup finished in {time.time() - t0:.1f}s")

gen_code = r'''
import os, sys, time, gc
from pathlib import Path
import torch
from PIL import Image

sys.path.insert(0, "/content/Hunyuan3D-2")
from hy3dgen.rembg import BackgroundRemover
from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

print("CUDA:", torch.cuda.is_available(), torch.cuda.get_device_name(0))
out_dir = Path("/content/outputs")
out_dir.mkdir(exist_ok=True)
rembg = BackgroundRemover()

def prep_rgba(path):
    im = Image.open(path).convert("RGB")
    return rembg(im)

# 1. Generate Jacket-ON 3D maquette using Hunyuan3D-2mv (Front Jacket-ON + 3/4 + Back ref for coherent 360 silhouette!)
print("\n=== Loading tencent/Hunyuan3D-2mv (fp16) ===")
t1 = time.time()
pipe_mv = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
    "tencent/Hunyuan3D-2mv",
    subfolder="hunyuan3d-dit-v2-mv",
    variant="fp16",
    use_safetensors=True,
)
pipe_mv.to("cuda", dtype=torch.float16)

img_on_front = prep_rgba("/content/refs/outfit_jacket_on_front_sq1024.png")
img_off_front = prep_rgba("/content/refs/outfit_jacket_off_front_sq1024.png")
img_back = prep_rgba("/content/refs/body_back_sq1024.png")

print("Generating maquette_jacket_on.glb (octree_resolution=320, steps=35)...")
mesh_on = pipe_mv(
    image={"front": img_on_front, "back": img_back},
    num_inference_steps=35,
    octree_resolution=320,
    num_chunks=20000,
    generator=torch.manual_seed(42),
    output_type="trimesh",
)[0]
mesh_on.export(str(out_dir / "maquette_jacket_on.glb"))
print(f"Saved maquette_jacket_on.glb: {len(mesh_on.vertices)} verts, {len(mesh_on.faces)} faces ({time.time()-t1:.1f}s)")

torch.cuda.empty_cache()
gc.collect()

t2 = time.time()
print("Generating maquette_jacket_off.glb (octree_resolution=320, steps=35)...")
mesh_off = pipe_mv(
    image={"front": img_off_front, "back": img_back},
    num_inference_steps=35,
    octree_resolution=320,
    num_chunks=20000,
    generator=torch.manual_seed(42),
    output_type="trimesh",
)[0]
mesh_off.export(str(out_dir / "maquette_jacket_off.glb"))
print(f"Saved maquette_jacket_off.glb: {len(mesh_off.vertices)} verts, {len(mesh_off.faces)} faces ({time.time()-t2:.1f}s)")
print("ALL MAQUETTES COMPLETE!")
'''

Path("/content/run_gen.py").write_text(gen_code)
subprocess.run([py, "/content/run_gen.py"], check=True)
