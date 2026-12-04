"""Colab Pro A100 Preflight: verify GPU, CUDA/nvcc, PyTorch, Python, uv, and disk space."""
import subprocess, sys, os, shutil

def run(cmd):
    print(f"$ {cmd}")
    r = subprocess.run(cmd, shell=True, text=True, capture_output=True)
    print(r.stdout.strip())
    if r.stderr.strip():
        print("STDERR:", r.stderr.strip()[:400])

run("nvidia-smi --query-gpu=name,memory.total,compute_cap --format=csv")
run("nvcc --version")
run("which uv || pip install -q uv && which uv")
run("python3 --version")
run("df -h /content")
import torch
print(f"Host torch: {torch.__version__}, cuda: {torch.version.cuda}, avail: {torch.cuda.is_available()}")
for p in ["/usr/local/cuda", "/usr/local/cuda-12.8", "/usr/local/cuda-12.6", "/usr/local/cuda-12.4", "/usr/local/cuda-13.0"]:
    if os.path.exists(p):
        print("CUDA path exists:", p)
