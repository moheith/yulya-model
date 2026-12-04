"""Phase 4B: Generate all AAA 2K/4K Cel-Ready Albedo, ILM, Hair_Shift, Toon_ColorRamp_LUT,
Outline_WidthMask, and true 16-bit Linear Face_SDF_16bit.png (compiled via akasaki1211/sdf_shadow_threshold_map)."""
import json
import math
import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import cv2

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
TEX = ROOT / "textures"
SDF_TOOL = ROOT / "blender" / "tools" / "sdf_shadow_threshold_map" / "run.py"
TEX.mkdir(parents=True, exist_ok=True)

meta = json.loads((TEX / "_uv_landmarks.json").read_text(encoding="utf-8"))
fl = meta["face_landmarks"]

def uv_to_px(u, v, size):
    # Blender UV v=0 is bottom, PIL/CV y=0 is top!
    return int(round(u * (size - 1))), int(round((1.0 - v) * (size - 1)))

# ==============================================================================
# 1. MAT_FACE_ALBEDO (2048x2048 sRGB) + MAT_FACE_ILM (2048x2048 Linear RGBA)
# ==============================================================================
print("Generating Mat_Face_Albedo.png & Mat_Face_ILM.png (2048x2048)...")
S_F = 2048
face_rgb = np.full((S_F, S_F, 3), (252, 229, 222), dtype=np.float32)  # porcelain #FCE5DE

# Subtle warm skin gradient around forehead/ears/jawline (keeping center face bright & luminous!)
yy, xx = np.mgrid[0:S_F, 0:S_F].astype(np.float32)
uu = xx / (S_F - 1)
vv = 1.0 - yy / (S_F - 1)

# Delicate pink anime cheek blush under BOTH eyes + crisp subtle diagonal hatch lines (///)!
for ck_key, sgn_dir in (("cheek_l", 1), ("cheek_r", -1)):
    ck = fl[ck_key]
    uc, vc = ck["uc"], ck["vc"]
    du = (uu - uc) / 0.055
    dv = (vv - vc) / 0.032
    blush = np.exp(-0.5 * (du * du + dv * dv)) * 0.55
    # Warm rosy anime blush (#F79CA8)
    blush_col = np.array([247.0, 152.0, 166.0], dtype=np.float32)
    face_rgb = face_rgb * (1.0 - blush[:, :, None]) + blush_col[None, None, :] * blush[:, :, None]

# Paint crisp subtle diagonal anime blush hatch lines (///) on BOTH cheeks using OpenCV anti-aliased lines
face_u8 = np.clip(face_rgb, 0, 255).astype(np.uint8)
for ck_key in ("cheek_l", "cheek_r"):
    ck = fl[ck_key]
    cx, cy = uv_to_px(ck["uc"], ck["vc"] - 0.004, S_F)
    hatch_layer = np.zeros_like(face_u8)
    mask_h = np.zeros((S_F, S_F), dtype=np.float32)
    for k in range(-2, 3):
        x0 = cx + k * 24 - 10
        y0 = cy + 18
        x1 = cx + k * 24 + 10
        y1 = cy - 18
        cv2.line(mask_h, (x0, y0), (x1, y1), 1.0, thickness=4, lineType=cv2.LINE_AA)
    mask_h = cv2.GaussianBlur(mask_h, (5, 5), 1.1) * 0.42
    hatch_col = np.array([235.0, 118.0, 134.0], dtype=np.float32)
    face_u8 = np.clip(face_u8.astype(np.float32) * (1 - mask_h[:, :, None]) + hatch_col * mask_h[:, :, None], 0, 255).astype(np.uint8)

# Soft pink anime lips (subtle upper-lip line & warm rosy lower lip tint!)
lp = fl["lips"]
du_l = (uu - lp["uc"]) / 0.036
dv_l = (vv - lp["vc"]) / 0.011
lip_mask = np.exp(-0.5 * (du_l * du_l + dv_l * dv_l)) * 0.52
lip_col = np.array([234.0, 138.0, 146.0], dtype=np.float32)
face_u8 = np.clip(face_u8.astype(np.float32) * (1 - lip_mask[:, :, None]) + lip_col * lip_mask[:, :, None], 0, 255).astype(np.uint8)
# Subtle crisp anime mouth parting line in neutral rest
lx0, ly0 = uv_to_px(lp["uc"] - 0.028, lp["vc"] + 0.002, S_F)
lx1, ly1 = uv_to_px(lp["uc"] + 0.028, lp["vc"] + 0.002, S_F)
cv2.line(face_u8, (lx0, ly0), (lx1, ly1), (155, 86, 92), thickness=4, lineType=cv2.LINE_AA)

# Tiny delicate anime nose tip shadow/blush dot
ns = fl["nose"]
nx, ny = uv_to_px(ns["uc"], ns["vc"], S_F)
cv2.circle(face_u8, (nx, ny + 4), 5, (215, 168, 160), -1, lineType=cv2.LINE_AA)

# Sclera region (U=[0.00..0.50], V=[0.00..0.15]): crisp white with soft upper-lid lavender-grey ambient shadow
y_sc0, y_sc1 = int((1.0 - 0.15) * S_F), S_F
x_sc0, x_sc1 = 0, int(0.50 * S_F)
sc_grad = np.linspace(0.0, 1.0, y_sc1 - y_sc0)[:, None, None]
# Top of sclera slightly shaded cool lavender-grey for realistic upper lash cast shadow
sclera_top = np.array([224.0, 218.0, 236.0])
sclera_bot = np.array([252.0, 250.0, 254.0])
face_u8[y_sc0:y_sc1, x_sc0:x_sc1] = np.clip(sclera_top * (1 - sc_grad**0.6) + sclera_bot * (sc_grad**0.6), 0, 255).astype(np.uint8)

# Eyelashes / Eyeline region (U=[0.50..1.00], V=[0.00..0.15]): rich dark espresso-black lashes + SOFT TAPERED CRIMSON-BROWN OUTER WING TIP!
x_la0, x_la1 = int(0.50 * S_F), S_F
face_u8[y_sc0:y_sc1, x_la0:x_la1] = (24, 12, 22)
# Soft feathered warm crimson-brown (#9C2E40) gradient strictly on outermost tapered 22% wing tip (NO blocky rectangle!)
lo_l = fl["lash_outer_l"]
lo_r = fl["lash_outer_r"]
lash_patch = face_u8[y_sc0:y_sc1, x_la0:x_la1].astype(np.float32)
ly, lx = np.mgrid[y_sc0:y_sc1, x_la0:x_la1].astype(np.float32)
lu = lx / (S_F - 1)
lv = 1.0 - ly / (S_F - 1)
w_wing_l = np.clip((lu - (lo_l["u1"] - 0.026)) / 0.026, 0.0, 1.0) * np.exp(-((lv - lo_l["vc"]) / 0.014) ** 2)
w_wing_r = np.clip(((lo_r["u0"] + 0.026) - lu) / 0.026, 0.0, 1.0) * np.exp(-((lv - lo_r["vc"]) / 0.014) ** 2)
w_wing = np.clip(w_wing_l + w_wing_r, 0.0, 1.0)
crimson_rgb = np.array([158.0, 46.0, 66.0], dtype=np.float32)
lash_patch = lash_patch * (1.0 - w_wing[:, :, None] * 0.85) + crimson_rgb * (w_wing[:, :, None] * 0.85)
face_u8[y_sc0:y_sc1, x_la0:x_la1] = np.clip(lash_patch, 0, 255).astype(np.uint8)

Image.fromarray(face_u8).save(TEX / "Mat_Face_Albedo.png")

# Face ILM (R=spec, G=shadow bias, B=AO, A=rim)
face_ilm = np.full((S_F, S_F, 4), (30, 128, 245, 90), dtype=np.uint8)
face_ilm[y_sc0:y_sc1, x_sc0:x_sc1] = (90, 200, 255, 40)  # glossy sclera
Image.fromarray(face_ilm).save(TEX / "Mat_Face_ILM.png")

# ==============================================================================
# 2. 16-BIT LINEAR FACE SDF (`textures/Face_SDF_16bit.png`) via akasaki1211/sdf_shadow_threshold_map!
# ==============================================================================
print("Compiling true 16-bit Face SDF via akasaki1211/sdf_shadow_threshold_map...")
sdf_frames_dir = TEX / "_sdf_frames"
sdf_frames_dir.mkdir(exist_ok=True)
S_SDF = 1024
yy_s, xx_s = np.mgrid[0:S_SDF, 0:S_SDF].astype(np.float32)
uu_s = xx_s / (S_SDF - 1)
vv_s = 1.0 - yy_s / (S_SDF - 1)

# Art-directed Genshin/WuWa anime face shadow progression across 9 azimuth steps (00=0° full lit -> 08=180° full shadow)
# Aligned to exact nose bridge U=0.500, V=0.436 and eye/cheek height V=0.46..0.54!
nose_u, nose_v = fl["nose"]["uc"], fl["nose"]["vc"]
for idx in range(9):
    t = idx / 8.0  # 0.0 -> 1.0
    if idx == 0:
        mask = np.ones((S_SDF, S_SDF), dtype=np.float32)
    elif idx == 8:
        mask = np.zeros((S_SDF, S_SDF), dtype=np.float32)
    else:
        # Smooth curved anime cheek terminator sweeping across face from U=0.92 (t~0.12) across nose U=0.50 (t=0.50) to U=0.08 (t~0.88)!
        # Curved crescent following cheek contour: bulges slightly right around cheek height V~0.46, recedes at forehead & chin!
        cheek_curve = 0.065 * np.exp(-((vv_s - 0.47) / 0.14) ** 2) - 0.045 * np.exp(-((vv_s - 0.68) / 0.16) ** 2)
        chin_curve  = -0.050 * np.exp(-((vv_s - 0.28) / 0.08) ** 2)
        split_u = (0.94 - 0.88 * t) + cheek_curve * math.sin(math.pi * t) + chin_curve * math.sin(math.pi * t)
        lit = (uu_s < split_u).astype(np.float32)
        # Add crisp small anime nose shadow triangle next to nose bridge at 30°..85° (idx 2..4)!
        if 2 <= idx <= 4:
            nt = (idx - 1) / 3.5
            nose_tri = ((uu_s > nose_u + 0.002) & (uu_s < nose_u + 0.015 + 0.032 * nt) &
                        (vv_s > nose_v - 0.030) & (vv_s < nose_v + 0.045) &
                        ((uu_s - nose_u) < (nose_v + 0.045 - vv_s) * (0.35 + 0.35 * nt)))
            lit[nose_tri] = 0.0
        # Keep eyes/sclera/lashes clean in bottom UV strip (V < 0.15 always lit!)
        lit[vv_s < 0.15] = 1.0
        mask = lit
    cv2.imwrite(str(sdf_frames_dir / f"{idx:02d}.png"), (mask * 255).astype(np.uint8))

# Remove any previous Face_SDF_16bit_gray*.png so sdf_shadow_threshold_map never prompts for overwrite!
for old_f in TEX.glob("Face_SDF_16bit_gray*.png"):
    old_f.unlink()

# Run akasaki1211/sdf_shadow_threshold_map/run.py non-interactively!
cmd = [
    sys.executable, str(SDF_TOOL),
    "-i", str(sdf_frames_dir),
    "-o", str(TEX),
    "-n", "Face_SDF_16bit_gray",
    "-b", "16",
    "-c", "gray",
    "-f", "bilateral",
    "-d", "11",
]
r = subprocess.run(cmd, input="y\n", capture_output=True, text=True, timeout=120)
print("SDF compiler output:", r.stdout.strip(), r.stderr.strip())
if r.returncode != 0:
    raise RuntimeError(f"sdf_shadow_threshold_map failed: {r.stderr}")

# Load compiled 16-bit grayscale SDF and pack cleanly into 16-bit Linear RGBA Face_SDF_16bit.png!
# R = SDF, G = horizontally flipped SDF (1.0 - U), B = face normal shadow blend (high on face, 0 on eyes strip), A = 65535
sdf_candidates = list(TEX.glob("Face_SDF_16bit_gray*.png"))
assert sdf_candidates, "No Face_SDF_16bit_gray*.png produced!"
sdf16 = cv2.imread(str(sdf_candidates[0]), cv2.IMREAD_UNCHANGED)
assert sdf16 is not None and sdf16.dtype == np.uint16, f"Expected uint16 SDF, got {sdf16.dtype if sdf16 is not None else None}"
if sdf16.ndim == 3:
    sdf16 = sdf16[:, :, 0]
# Smooth gently for silky 16-bit precision across every degree of sun angle
sdf_f = cv2.GaussianBlur(sdf16.astype(np.float32), (9, 9), 2.2)
sdf_r = np.clip(sdf_f, 0, 65535).astype(np.uint16)
sdf_g = np.fliplr(sdf_r)
sdf_b = np.full_like(sdf_r, 65535)
sdf_b[int((1.0 - 0.15) * sdf_r.shape[0]):, :] = 0  # sclera/lash strip uses standard toon, not SDF
sdf_a = np.full_like(sdf_r, 65535)
# OpenCV writes BGRA! So pack (B, G, R, A) so RGBA reads as (R=sdf_r, G=sdf_g, B=sdf_b, A=sdf_a)!
sdf_bgra16 = np.stack([sdf_b, sdf_g, sdf_r, sdf_a], axis=-1)
cv2.imwrite(str(TEX / "Face_SDF_16bit.png"), sdf_bgra16)
# Verify written PNG is true 16-bit RGBA
chk_sdf = cv2.imread(str(TEX / "Face_SDF_16bit.png"), cv2.IMREAD_UNCHANGED)
assert chk_sdf.dtype == np.uint16 and chk_sdf.shape[2] == 4, f"Face_SDF_16bit verification failed: {chk_sdf.shape}, {chk_sdf.dtype}"
print(f"VERIFIED true 16-bit Linear RGBA textures/Face_SDF_16bit.png: shape={chk_sdf.shape}, dtype={chk_sdf.dtype}")

# ==============================================================================
# 3. MAT_EYES_IRIS_ALBEDO (2048x2048 sRGB) + ILM (Luminous Faceted Violet-Lavender Anime Eyes!)
# ==============================================================================
print("Generating Mat_Eyes_Iris_Albedo.png & ILM (2048x2048)...")
S_E = 2048
eye_img = np.full((S_E, S_E, 3), (38, 18, 68), dtype=np.float32)
yy_e, xx_e = np.mgrid[0:S_E, 0:S_E].astype(np.float32)
uu_e = xx_e / (S_E - 1)
vv_e = 1.0 - yy_e / (S_E - 1)

# Paint BOTH irises centered at (0.25, 0.50) and (0.75, 0.50), radii (0.21, 0.34)
for uc_i in (0.25, 0.75):
    dx = (uu_e - uc_i) / 0.21
    dy = (vv_e - 0.50) / 0.34
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)
    in_iris = r <= 1.05

    # Vertical anime eye gradient: deep royal violet upper half (#421C78) -> vibrant amethyst mid (#8B48E8) -> luminous pale lavender lower crescent (#E8C8FF)!
    t_v = np.clip((dy + 1.0) * 0.5, 0.0, 1.0)  # 0=bottom, 1=top
    # Faceted angular crystal rays radiating from pupil
    facets = 0.5 + 0.5 * np.cos(ang * 14.0 + r * 3.0)
    facets2 = 0.5 + 0.5 * np.sin(ang * 22.0)

    col = np.zeros((S_E, S_E, 3), dtype=np.float32)
    # Rich high-contrast HoYoverse jewel eye gradient: deep midnight-violet upper half (#2C0E5C) -> vivid royal amethyst (#843AE4) -> bright pale lavender lower crescent (#F0D8FF)!
    c_top = np.array([38.0, 12.0, 82.0])
    c_mid = np.array([138.0, 58.0, 228.0])
    c_bot = np.array([244.0, 218.0, 255.0])  # crisp luminous lower crescent glow!
    w_bot = np.clip((0.50 - t_v) / 0.42, 0.0, 1.0) ** 1.25 * np.exp(-((r - 0.60) / 0.26) ** 2)
    w_top = np.clip((t_v - 0.36) / 0.56, 0.0, 1.0) ** 1.05
    col = c_mid * (1 - w_top[:, :, None]) + c_top * w_top[:, :, None]
    col = col * (1 - w_bot[:, :, None] * 0.90) + c_bot * (w_bot[:, :, None] * 0.90)
    col += (facets[:, :, None] * 24.0 + facets2[:, :, None] * 14.0) * (1.0 - w_top[:, :, None] * 0.55)

    # Bold dark indigo-violet outer limbal ring (r in 0.80..1.02) for crisp anime eye contrast!
    limbal = np.clip((r - 0.80) / 0.14, 0.0, 1.0)
    col = col * (1 - limbal[:, :, None] * 0.85) + np.array([22.0, 8.0, 44.0]) * (limbal[:, :, None] * 0.85)

    # Dark faceted pupil center (r < 0.30, slightly taller oval)
    r_pup = np.sqrt((dx / 0.28) ** 2 + ((dy - 0.04) / 0.34) ** 2)
    pup = np.clip((1.05 - r_pup) / 0.14, 0.0, 1.0)
    col = col * (1 - pup[:, :, None] * 0.88) + np.array([26.0, 10.0, 52.0]) * (pup[:, :, None] * 0.88)

    # Delicate inner ring around pupil (bright lavender-pink gem rim)
    p_rim = np.exp(-((r_pup - 1.12) / 0.14) ** 2) * (1.0 - w_top * 0.6)
    col = col + np.array([95.0, 65.0, 120.0]) * p_rim[:, :, None]

    # CRISP WHITE SPECULAR CATCHLIGHTS (matching Sheets #2-#4!):
    # 1. Large upper-left oval highlight
    hl1 = np.sqrt(((dx + 0.38) / 0.22) ** 2 + ((dy - 0.36) / 0.20) ** 2)
    m_hl1 = np.clip((1.0 - hl1) / 0.12, 0.0, 1.0)
    # 2. Small lower-right circular dot
    hl2 = np.sqrt(((dx - 0.34) / 0.11) ** 2 + ((dy + 0.34) / 0.11) ** 2)
    m_hl2 = np.clip((1.0 - hl2) / 0.14, 0.0, 1.0)
    # 3. Delicate micro-sparkles (upper-right & lower-left)
    hl3 = np.sqrt(((dx - 0.44) / 0.065) ** 2 + ((dy - 0.22) / 0.065) ** 2)
    m_hl3 = np.clip((1.0 - hl3) / 0.18, 0.0, 1.0) * 0.85
    m_hl = np.clip(m_hl1 + m_hl2 + m_hl3, 0.0, 1.0)
    col = col * (1 - m_hl[:, :, None]) + np.array([255.0, 253.0, 255.0]) * m_hl[:, :, None]

    eye_img[in_iris] = np.clip(col[in_iris], 0, 255)

Image.fromarray(eye_img.astype(np.uint8)).save(TEX / "Mat_Eyes_Iris_Albedo.png")
# Iris ILM (bright emissive mask in Alpha so eyes stay luminous even in shadow!)
eye_ilm = np.full((S_E, S_E, 4), (120, 200, 255, 165), dtype=np.uint8)
Image.fromarray(eye_ilm).save(TEX / "Mat_Eyes_Iris_ILM.png")

# ==============================================================================
# 4. MAT_EYEBROWS_ALBEDO (1024x1024 sRGB — Soft Muted Dusty Violet / Lavender-Purple!)
# ==============================================================================
brow_img = np.full((1024, 1024, 3), (138, 102, 192), dtype=np.uint8)  # #8A66C0 muted dusty violet
Image.fromarray(brow_img).save(TEX / "Mat_Eyebrows_Albedo.png")

# ==============================================================================
# 5. MAT_HAIR_ALBEDO (2048x2048 sRGB) + ILM + HAIR_SHIFT.PNG (Anisotropic Angel-Ring!)
# ==============================================================================
print("Generating Mat_Hair_Albedo.png, ILM & Hair_Shift.png...")
S_H = 2048
yy_h, xx_h = np.mgrid[0:S_H, 0:S_H].astype(np.float32)
u_h = xx_h / (S_H - 1)
v_h = 1.0 - yy_h / (S_H - 1)  # V=0 root, V=1 tip!

# Smooth vertical anime hair color ramp: deep violet roots -> lush lavender-lilac midtone -> soft crown highlight -> slightly richer violet tips
c_root = np.array([124.0, 86.0, 178.0])   # #7C56B2
c_mid  = np.array([192.0, 156.0, 238.0])  # #C09CEE
c_hi   = np.array([228.0, 208.0, 255.0])  # #E4D0FF
c_tip  = np.array([162.0, 122.0, 218.0])  # #A27ADA

# Multi-frequency vertical strand striations along U (gives silky hand-painted anime hair fiber detail!)
rng = np.random.default_rng(7)
striations = np.zeros(S_H, dtype=np.float32)
for freq, amp in ((24, 0.25), (64, 0.35), (140, 0.25), (320, 0.15)):
    phase = rng.uniform(0, 2 * math.pi)
    striations += amp * np.sin(np.linspace(0, freq * 2 * math.pi, S_H) + phase)
striations = striations[None, :]  # (1, S_H)

hair_col = np.zeros((S_H, S_H, 3), dtype=np.float32)
t_root = np.clip(v_h / 0.22, 0.0, 1.0)
t_tip  = np.clip((v_h - 0.72) / 0.28, 0.0, 1.0)
base_h = c_root * (1 - t_root[:, :, None]) + c_mid * t_root[:, :, None]
base_h = base_h * (1 - t_tip[:, :, None]) + c_tip * t_tip[:, :, None]
# Add subtle painted angel-ring highlight band near V ~ 0.24..0.34 modulated by jagged strand offset!
ring_v = 0.28 + 0.035 * np.sin(u_h * 18.0 * math.pi) + 0.018 * np.cos(u_h * 42.0 * math.pi)
ring_band = np.exp(-((v_h - ring_v) / 0.045) ** 2) * (0.45 + 0.55 * np.clip(striations * 0.5 + 0.5, 0, 1))
hair_col = base_h * (1 - ring_band[:, :, None] * 0.45) + c_hi * (ring_band[:, :, None] * 0.45)
# Add delicate painted strand shading
hair_col += striations[:, :, None] * 11.0
Image.fromarray(np.clip(hair_col, 0, 255).astype(np.uint8)).save(TEX / "Mat_Hair_Albedo.png")

# Hair ILM: R=anisotropic spec mask, G=shadow bias, B=root AO, A=rim highlight
hair_ilm = np.zeros((S_H, S_H, 4), dtype=np.uint8)
hair_ilm[:, :, 0] = np.clip(160 + striations * 55, 80, 240).astype(np.uint8)
hair_ilm[:, :, 1] = 128
hair_ilm[:, :, 2] = np.clip(170 + 80 * t_root, 150, 255).astype(np.uint8)
hair_ilm[:, :, 3] = 185
Image.fromarray(hair_ilm).save(TEX / "Mat_Hair_ILM.png")

# Hair_Shift.png (1024x1024 Linear tangent shift for jagged anime angel-ring specular!)
S_HS = 1024
x_hs = np.linspace(0, 1, S_HS, dtype=np.float32)
shift_1d = 0.5 + 0.24 * np.sin(x_hs * 28 * math.pi) + 0.14 * np.sin(x_hs * 74 * math.pi + 1.1) + 0.08 * np.cos(x_hs * 160 * math.pi)
shift_2d = np.repeat(np.clip(shift_1d * 255, 0, 255).astype(np.uint8)[None, :], S_HS, axis=0)
Image.fromarray(shift_2d).save(TEX / "Hair_Shift.png")

# ==============================================================================
# 6. MAT_BODY_SKIN_ALBEDO (2048x2048 sRGB) + ILM (Porcelain Skin + Opaque Fresnel Stockings + Nails + Mouth!)
# ==============================================================================
print("Generating Mat_Body_Skin_Albedo.png & ILM (2048x2048)...")
S_B = 2048
body_img = np.full((S_B, S_B, 3), (252, 229, 222), dtype=np.uint8)  # porcelain #FCE5DE
body_ilm = np.full((S_B, S_B, 4), (40, 128, 240, 95), dtype=np.uint8)

# Rasterize exact stocking, stocking_band, and nail zones from 3D polygon UVs!
stock_mask = np.zeros((S_B, S_B), dtype=np.uint8)
band_mask  = np.zeros((S_B, S_B), dtype=np.uint8)
nail_mask  = np.zeros((S_B, S_B), dtype=np.uint8)

for item in meta["body_uv_polys"]:
    z = item["zone"]
    if z == "skin":
        continue
    pts = np.array([uv_to_px(u, v, S_B) for u, v in item["uv"]], dtype=np.int32)
    if z == "stocking":
        cv2.fillPoly(stock_mask, [pts], 255)
    elif z == "stocking_band":
        cv2.fillPoly(band_mask, [pts], 255)
    elif z == "nail":
        cv2.fillPoly(nail_mask, [pts], 255)

# Cleanly smooth stocking & band UV masks horizontally so thigh-high cuff border is razor-straight (ZERO jagged/serrated edge!)
k_h = cv2.getStructuringElement(cv2.MORPH_RECT, (25, 5))
stock_mask = cv2.morphologyEx(stock_mask, cv2.MORPH_CLOSE, k_h)
stock_mask = cv2.GaussianBlur(stock_mask, (15, 7), 3.0)
stock_mask = (stock_mask > 110).astype(np.uint8) * 255
band_mask  = cv2.morphologyEx(band_mask, cv2.MORPH_CLOSE, k_h)
band_mask  = cv2.GaussianBlur(band_mask, (15, 7), 3.0)
band_mask  = (band_mask > 110).astype(np.uint8) * 255
nail_mask  = cv2.dilate(nail_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), iterations=1)

# Paint opaque sheer dark charcoal-purple stockings (#4A3A54 warm skin-through center tone -> darkens via shader Fresnel rim!)
body_img[stock_mask > 0] = (76, 58, 86)
body_ilm[stock_mask > 0] = (115, 118, 225, 150)  # silky nylon sheen & rim!
# Paint crisp vibrant-purple top stocking band (#733CC6) with dark edge trim!
body_img[band_mask > 0] = (116, 62, 198)
body_ilm[band_mask > 0] = (130, 128, 240, 120)
# Paint glossy lavender-purple fingernails (#B48AE8) on fingertips!
body_img[nail_mask > 0] = (182, 138, 234)
body_ilm[nail_mask > 0] = (210, 140, 255, 130)

# Paint dedicated Base_MouthInterior clean UV corner (V=[0.84..0.99]):
# U=[0.00..0.11] = bright ivory upper teeth (#FAF7F5),
# U=[0.11..0.22] = rich warm berry-rose inner mouth cavity (#A83E56),
# U=[0.22..0.34] = soft coral-pink anime tongue (#EE8298)!
y_m0, y_m1 = 0, int((1.0 - 0.83) * S_B)
body_img[y_m0:y_m1, 0:int(0.11 * S_B)] = (250, 247, 245)                  # crisp upper teeth
body_img[y_m0:y_m1, int(0.11 * S_B):int(0.22 * S_B)] = (168, 62, 86)      # warm berry-rose mouth interior!
body_img[y_m0:y_m1, int(0.22 * S_B):int(0.34 * S_B)] = (238, 130, 152)    # coral-pink anime tongue!
body_ilm[y_m0:y_m1, 0:int(0.34 * S_B)] = (65, 165, 255, 15)

Image.fromarray(body_img).save(TEX / "Mat_Body_Skin_Albedo.png")
Image.fromarray(body_ilm).save(TEX / "Mat_Body_Skin_ILM.png")

# ==============================================================================
# 7. MAT_OUTFIT_ALBEDO (4096x4096 sRGB) + MAT_OUTFIT_ILM (4096x4096 Linear)
# ==============================================================================
print("Generating 4K Mat_Outfit_Albedo.png & Mat_Outfit_ILM.png (4096x4096)...")
S_O = 4096
out_img = np.full((S_O, S_O, 3), (24, 21, 32), dtype=np.uint8)
out_ilm = np.full((S_O, S_O, 4), (150, 128, 235, 110), dtype=np.uint8)

# Q1 (U: 0.00..0.50, V: 0.50..1.00 -> px x=[0..2048], y=[0..2048]):
# SEAMLESS 360° BLACK-AND-PURPLE DOUBLE-LINE TARTAN PLAID (NO solid purple hem stripe — exact Sheet #2 & #4 match!)
P_SZ = 2048
plaid = np.full((P_SZ, P_SZ, 3), (24, 20, 34), dtype=np.float32)  # rich dark charcoal-plum wool base
# Repeat 12 clean tartan cells around 360° circumference (U) and 3.5 cells vertically (V)!
yy_p, xx_p = np.mgrid[0:P_SZ, 0:P_SZ].astype(np.float32)
tx = (xx_p / P_SZ * 12.0) % 1.0
ty = (yy_p / P_SZ * 3.2) % 1.0

# Broad deep-violet check bands
broad_x = (tx > 0.16) & (tx < 0.44)
broad_y = (ty > 0.16) & (ty < 0.44)
plaid[broad_x] += np.array([34.0, 18.0, 62.0])
plaid[broad_y] += np.array([34.0, 18.0, 62.0])
# Crisp DOUBLE lavender-violet accent lines (signature Sheet #2/#4 double-line tartan!)
dbl_x = ((np.abs(tx - 0.66) < 0.022) | (np.abs(tx - 0.75) < 0.022))
dbl_y = ((np.abs(ty - 0.66) < 0.022) | (np.abs(ty - 0.75) < 0.022))
plaid[dbl_x] = np.array([138.0, 82.0, 218.0])
plaid[dbl_y] = np.array([138.0, 82.0, 218.0])
plaid[dbl_x & dbl_y] = np.array([196.0, 152.0, 250.0])  # bright lavender intersections!
# Fine secondary thin lilac pinstripe inside broad band
pin_x = (np.abs(tx - 0.30) < 0.011)
pin_y = (np.abs(ty - 0.30) < 0.011)
plaid[pin_x] += np.array([48.0, 28.0, 88.0])
plaid[pin_y] += np.array([48.0, 28.0, 88.0])
# Subtle diagonal twill wool weave micro-texture
twill = (((xx_p.astype(np.int32) + yy_p.astype(np.int32)) % 4) < 2).astype(np.float32) * 5.0
plaid += twill[:, :, None]
out_img[0:P_SZ, 0:P_SZ] = np.clip(plaid, 0, 255).astype(np.uint8)
out_ilm[0:P_SZ, 0:P_SZ] = (55, 128, 235, 70)  # matte woven tartan fabric

# Q2 (U: 0.50..0.75, V: 0.50..0.75 -> px x=[2048..3072], y=[1024..2048]): Glossy Black Tech-Leather
grain = rng.normal(0, 3.5, (1024, 1024, 1)).astype(np.float32)
blk_lth = np.clip(np.array([26.0, 22.0, 34.0]) + grain, 14, 48).astype(np.uint8)
out_img[1024:2048, 2048:3072] = blk_lth
out_ilm[1024:2048, 2048:3072] = (185, 125, 240, 145)  # glossy leather specular & crisp rim!

# Q3 (U: 0.75..1.00, V: 0.50..0.75 -> px x=[3072..4096], y=[1024..2048]): Vibrant Purple Piping/Platform Sole/Hair Cuff Band
purp_trim = np.clip(np.array([124.0, 62.0, 218.0]) + grain, 50, 245).astype(np.uint8)
out_img[1024:2048, 3072:4096] = purp_trim
out_ilm[1024:2048, 3072:4096] = (165, 130, 245, 140)

# Q4 (U: 0.50..0.75, V: 0.75..1.00 -> px x=[2048..3072], y=[0..1024]): Matte-Satin Black Techwear Bomber Shell
rip = ((((np.arange(1024)[:, None] % 8) == 0) | ((np.arange(1024)[None, :] % 8) == 0)).astype(np.float32) * 5.0)[:, :, None]
jkt_shell = np.clip(np.array([30.0, 27.0, 40.0]) + rip + grain * 0.6, 18, 56).astype(np.uint8)
out_img[0:1024, 2048:3072] = jkt_shell
out_ilm[0:1024, 2048:3072] = (110, 126, 238, 125)  # satin-matte bomber nylon

# Q5 (U: 0.75..1.00, V: 0.75..1.00 -> px x=[3072..4096], y=[0..1024]): Vibrant Purple Bomber Inner Lining
jkt_lin = np.clip(np.array([138.0, 74.0, 232.0]) + rip * 0.8, 60, 250).astype(np.uint8)
out_img[0:1024, 3072:4096] = jkt_lin
out_ilm[0:1024, 3072:4096] = (105, 135, 245, 110)

# Q6 (U: 0.00..0.25, V: 0.00..0.25 -> px x=[0..1024], y=[3072..4096]): Dark Matte Rubber Lugged Tread
lug = ((((np.arange(1024)[:, None] // 32) + (np.arange(1024)[None, :] // 32)) % 2) * 8)[:, :, None]
out_img[3072:4096, 0:1024] = np.clip(np.array([18, 16, 22]) + lug, 10, 40).astype(np.uint8)
out_ilm[3072:4096, 0:1024] = (35, 120, 220, 40)

# Helper to load crisp bold sans font on Windows
def get_font(sz):
    for fpath in [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\consolab.ttf",
    ]:
        if Path(fpath).exists():
            return ImageFont.truetype(fpath, sz)
    return ImageFont.load_default()

# Q7 (U: 0.50..0.75, V: 0.00..0.25 -> px x=[2048..3072], y=[3072..4096]):
# RIGHT SLEEVE PATCH — Clean Monochrome "UNIT 7 / YULYA" + Sharp Square QR Grid (replaces garbled AI text!)
p_r = Image.new("RGB", (1024, 1024), (20, 18, 26))
dr = ImageDraw.Draw(p_r)
dr.rectangle([48, 48, 976, 976], outline=(240, 238, 248), width=14)
dr.rectangle([76, 76, 948, 948], outline=(138, 86, 220), width=5)
dr.text((120, 120), "UNIT 7", fill=(246, 244, 255), font=get_font(148))
dr.text((126, 290), "YULYA // SPEC-07", fill=(204, 186, 242), font=get_font(66))
dr.line([120, 390, 904, 390], fill=(240, 238, 248), width=8)
# Crisp deterministic QR code grid (15x15 modules)
qr_x0, qr_y0, cell = 130, 440, 30
qr_rng = np.random.default_rng(77)
qr_grid = (qr_rng.random((15, 15)) > 0.45).astype(int)
# Add 3 crisp QR finder squares
for fy, fx in ((0, 0), (0, 10), (10, 0)):
    qr_grid[fy:fy+5, fx:fx+5] = 1
    qr_grid[fy+1:fy+4, fx+1:fx+4] = 0
    qr_grid[fy+2, fx+2] = 1
for r_i in range(15):
    for c_i in range(15):
        if qr_grid[r_i, c_i]:
            dr.rectangle([qr_x0 + c_i*cell, qr_y0 + r_i*cell, qr_x0 + (c_i+1)*cell - 2, qr_y0 + (r_i+1)*cell - 2], fill=(246, 244, 255))
dr.text((620, 480), "SEC-A", fill=(235, 232, 245), font=get_font(62))
dr.text((620, 565), "07-04", fill=(235, 232, 245), font=get_font(62))
dr.text((620, 650), "VRM10", fill=(168, 128, 238), font=get_font(56))
out_img[3072:4096, 2048:3072] = np.array(p_r)
out_ilm[3072:4096, 2048:3072] = (75, 128, 245, 90)

# Q8 (U: 0.75..1.00, V: 0.00..0.25 -> px x=[3072..4096], y=[3072..4096]):
# LEFT SLEEVE PATCH — Stylized White Cyber-Wing Emblem + Crisp "07" + Vertical Barcode!
p_l = Image.new("RGB", (1024, 1024), (20, 18, 26))
dl = ImageDraw.Draw(p_l)
dl.rectangle([48, 48, 976, 976], outline=(240, 238, 248), width=14)
# Stylized crisp white cyber-wing polygon feathers (left-center)
wing_feathers = [
    [(140, 220), (560, 140), (490, 235), (210, 290)],
    [(160, 325), (540, 260), (470, 350), (220, 390)],
    [(185, 425), (495, 380), (435, 455), (235, 485)],
    [(215, 515), (435, 485), (385, 550), (255, 570)],
]
for poly in wing_feathers:
    dl.polygon(poly, fill=(246, 244, 255))
# Crisp "07" emblem below wing
dl.text((150, 635), "07", fill=(246, 244, 255), font=get_font(215))
dl.text((425, 760), "UNIT", fill=(182, 138, 246), font=get_font(72))
# Sharp vertical barcode on right column
bx = 670
bar_widths = [14, 6, 22, 8, 10, 18, 6, 14, 24, 8, 12, 6, 18, 10, 14]
for idx_b, bw in enumerate(bar_widths):
    if idx_b % 2 == 0:
        dl.rectangle([bx, 130, bx + bw, 890], fill=(244, 242, 252))
    bx += bw + 6
out_img[3072:4096, 3072:4096] = np.array(p_l)
out_ilm[3072:4096, 3072:4096] = (75, 128, 245, 90)

# Q9 (U: 0.50..0.75, V: 0.25..0.50 -> px x=[2048..3072], y=[2048..3072]):
# JACKET BACK YOKE — Crisp Subtle Monochrome "UNIT 7" Back Graphic!
p_bk = Image.new("RGB", (1024, 1024), (30, 27, 40))
db = ImageDraw.Draw(p_bk)
db.line([140, 340, 884, 340], fill=(158, 118, 226), width=8)
db.text((160, 390), "UNIT 7", fill=(235, 232, 248), font=get_font(196))
db.text((285, 620), "YULYA // 07", fill=(176, 152, 222), font=get_font(68))
db.line([140, 725, 884, 725], fill=(158, 118, 226), width=8)
out_img[2048:3072, 2048:3072] = np.array(p_bk)
out_ilm[2048:3072, 2048:3072] = (110, 126, 238, 125)

Image.fromarray(out_img).save(TEX / "Mat_Outfit_Albedo.png")
Image.fromarray(out_ilm).save(TEX / "Mat_Outfit_ILM.png")

# ==============================================================================
# 8. MAT_GEMS_METAL_ALBEDO (2048x2048 sRGB) + ILM (Left = Brushed Silver, Right = Luminous Amethyst!)
# ==============================================================================
print("Generating Mat_Gems_Metal_Albedo.png & ILM (2048x2048)...")
S_G = 2048
gm_img = np.zeros((S_G, S_G, 3), dtype=np.uint8)
gm_ilm = np.zeros((S_G, S_G, 4), dtype=np.uint8)

# Left half (U < 0.5): Brushed Metallic Silver (#DCE0EC)
brush = rng.normal(0, 4.0, (S_G, 1, 1))
gm_img[:, :1024] = np.clip(np.array([220.0, 224.0, 236.0]) + brush, 195, 250).astype(np.uint8)
gm_ilm[:, :1024] = (242, 130, 250, 160)  # high metallic!

# Right half (U >= 0.5): Luminous Faceted Amethyst Crystal (#9C4EF8 -> #EACFFF glowing core facets!)
yy_g, xx_g = np.mgrid[0:S_G, 0:1024].astype(np.float32)
gx = (xx_g / 1024.0 - 0.5) * 2.0
gy = (yy_g / S_G - 0.5) * 2.0
gr = np.sqrt(gx * gx + gy * gy)
g_fac = 0.5 + 0.5 * np.cos(np.arctan2(gy, gx) * 6.0)
gem_c = np.array([152.0, 68.0, 246.0]) * (1 - np.clip(1.0 - gr, 0, 1)[:, :, None] * 0.45) + np.array([240.0, 212.0, 255.0]) * (np.clip(1.0 - gr, 0, 1)[:, :, None] * 0.45)
gem_c += g_fac[:, :, None] * 24.0
gm_img[:, 1024:] = np.clip(gem_c, 0, 255).astype(np.uint8)
gm_ilm[:, 1024:] = (180, 190, 255, 235)  # high selective bloom emission in Alpha!

Image.fromarray(gm_img).save(TEX / "Mat_Gems_Metal_Albedo.png")
Image.fromarray(gm_ilm).save(TEX / "Mat_Gems_Metal_ILM.png")

# ==============================================================================
# 9. TOON_COLORRAMP_LUT.PNG (512x64 sRGB) & OUTLINE_WIDTHMASK.PNG (1024x1024 Linear)
# ==============================================================================
# Row 0..31: Porcelain Skin cel ramp (cool shadow -> warm rosy fake-SSS terminator #D99B98 -> crisp lit #FFFFFF)
# Row 32..63: Cool Violet-Shifted Hair/Outfit cel ramp (#6B489E shadow -> crisp lit #FFFFFF)
lut = np.zeros((64, 512, 3), dtype=np.uint8)
x_t = np.linspace(0.0, 1.0, 512)
for i, t in enumerate(x_t):
    # Skin row: shadow (<0.47), warm rosy SSS terminator band (0.47..0.53), lit (>0.53)
    if t < 0.46:
        c_s = (218, 174, 174)
    elif t < 0.53:
        u = (t - 0.46) / 0.07
        sss = math.sin(math.pi * u)
        c_s = (
            int(218 + 37 * u + 12 * sss),
            int(174 + 81 * u - 18 * sss),
            int(174 + 81 * u - 16 * sss),
        )
    else:
        c_s = (255, 255, 255)
    lut[0:32, i] = np.clip(c_s, 0, 255)

    # Hair/Outfit row: cool deep-violet shadow shift (<0.48) -> sharp anime cel step -> lit
    if t < 0.47:
        c_h = (138, 108, 178)
    elif t < 0.52:
        u = (t - 0.47) / 0.05
        c_h = (int(138 + 117 * u), int(108 + 147 * u), int(178 + 77 * u))
    else:
        c_h = (255, 255, 255)
    lut[32:64, i] = np.clip(c_h, 0, 255)
Image.fromarray(lut).save(TEX / "Toon_ColorRamp_LUT.png")

# Outline_WidthMask.png (1024x1024 Linear: 0.0 on inner face/nose, 0.45 on jawline, 0.95 outer silhouette)
ow = np.full((1024, 1024), 115, dtype=np.uint8)  # 0.45 default jaw/face contour
# Zero out inner face (nose, lips, eyes center) so NO ugly inner lines cross face!
y_ow, x_ow = np.mgrid[0:1024, 0:1024].astype(np.float32)
u_ow = x_ow / 1023.0; v_ow = 1.0 - y_ow / 1023.0
inner_face = np.sqrt(((u_ow - 0.50) / 0.22) ** 2 + ((v_ow - 0.48) / 0.19) ** 2) < 1.0
ow[inner_face] = 0
ow = cv2.GaussianBlur(ow, (31, 31), 10.0)
Image.fromarray(ow).save(TEX / "Outline_WidthMask.png")

print("ALL Phase 4B textures generated cleanly in textures/!")
