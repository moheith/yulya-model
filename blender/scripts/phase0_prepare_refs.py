"""Phase 0: Safe Unicode glob resolution, watermark cleaning, and clean orthographic plate extraction."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
import cv2

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
PICS = ROOT / "pics"
REFS = ROOT / "refs"
QA = ROOT / "qa_renders"
REFS.mkdir(parents=True, exist_ok=True)
QA.mkdir(parents=True, exist_ok=True)

# 1. Check for any video files in pics/
video_exts = {".mp4", ".mov", ".mkv", ".webm", ".gif"}
videos = [p for p in PICS.iterdir() if p.suffix.lower() in video_exts]
print("Videos found in pics/:", [str(v) for v in videos])

# 2. Resolve 4 canonical reference sheets safely via glob
def find_one(pattern: str) -> Path:
    matches = list(PICS.glob(pattern))
    if len(matches) != 1:
        raise FileNotFoundError(f"Expected 1 match for {pattern}, got {matches}")
    return matches[0]

sheet1_path = find_one("*7e1199c6*.png")
sheet2_path = find_one("*ea8e16be*.png")
sheet3_path = find_one("*bece193d*.png")
sheet4_path = find_one("*jr0cz8jr0cz8jr0c*.png")

s1 = np.array(Image.open(sheet1_path).convert("RGB"))
s2 = np.array(Image.open(sheet2_path).convert("RGB"))
s3 = np.array(Image.open(sheet3_path).convert("RGB"))
s4 = np.array(Image.open(sheet4_path).convert("RGB"))
print(f"Sheet1: {s1.shape}, Sheet2: {s2.shape}, Sheet3: {s3.shape}, Sheet4: {s4.shape}")

def find_nonwhite_bbox(img: np.ndarray, thresh: int = 248):
    mask = np.any(img < thresh, axis=2)
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return (0, 0, img.shape[1], img.shape[0])
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1

def pad_to_canvas(crop: np.ndarray, target_w: int, target_h: int, pad_ratio: float = 0.05) -> np.ndarray:
    h, w = crop.shape[:2]
    avail_w = int(target_w * (1.0 - 2 * pad_ratio))
    avail_h = int(target_h * (1.0 - 2 * pad_ratio))
    scale = min(avail_w / w, avail_h / h)
    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    resized = cv2.resize(crop, (nw, nh), interpolation=cv2.INTER_LANCZOS4)
    canvas = np.full((target_h, target_w, 3), 255, dtype=np.uint8)
    ox = (target_w - nw) // 2
    oy = (target_h - nh) // 2
    canvas[oy:oy+nh, ox:ox+nw] = resized
    return canvas

# --- Sheet 1: Clean bottom-right AI badge & sparkle first ---
s1_clean = s1.copy()
# Find connected non-white regions along horizontal bands in Sheet 1
# Sheet 1 is 2752x1536 -> 3 figures evenly spaced: left ~[0:970], mid ~[970:1760], right ~[1760:2752]
# Clean bottom-right watermark area: sparkle is around x=2400..2752, y=1150..1536 (well right of right foot!)
# Let's check exact x_max of back view legs at y > 1100
back_legs_band = s1_clean[1050:1536, 1800:2400]
lx0, ly0, lx1, ly1 = find_nonwhite_bbox(back_legs_band, thresh=240)
print(f"Sheet 1 back legs x range in [1800..2400]: {1800+lx0}..{1800+lx1}")
# Erase everything x >= 2410, y >= 1150 (sparkle + AI pill + AI text) to pure white
s1_clean[1150:, 2410:] = 255

# Find exact horizontal split columns (pure white vertical gutters) between the 3 figures in Sheet 1
col_nonwhite = np.any(s1_clean < 245, axis=(0, 2))
# Find gaps around x=900..1150 and x=1650..1850
def find_split(start, end):
    white_cols = [x for x in range(start, end) if not col_nonwhite[x]]
    return int(np.median(white_cols)) if white_cols else (start + end) // 2

split12 = find_split(900, 1150)
split23 = find_split(1650, 1900)
print(f"Sheet 1 splits: {split12}, {split23}")

views_s1 = {
    "body_front": s1_clean[:, :split12],
    "body_threequarter": s1_clean[:, split12:split23],
    "body_back": s1_clean[:, split23:],
}
# Normalize all 3 body views to identical vertical scale so head-to-foot height matches 1:1!
bboxes_s1 = {k: find_nonwhite_bbox(v, thresh=245) for k, v in views_s1.items()}
print("Sheet 1 view bboxes:", bboxes_s1)
# Compute common vertical span across all 3 views for 1:1 orthographic height lock
ymin_all = min(b[1] for b in bboxes_s1.values())
ymax_all = max(b[3] for b in bboxes_s1.values())
common_h = ymax_all - ymin_all
for name, img in views_s1.items():
    x0, y0, x1, y1 = bboxes_s1[name]
    # Keep exact vertical alignment [ymin_all:ymax_all] and center horizontally
    strip = img[ymin_all:ymax_all, max(0, x0-12):min(img.shape[1], x1+12)]
    out = pad_to_canvas(strip, 1536, 2048, pad_ratio=0.05)
    Image.fromarray(out).save(REFS / f"{name}.png")
    # Also save 1024x1024 square padded version for AI multi-view tools
    sq = pad_to_canvas(strip, 1024, 1024, pad_ratio=0.05)
    Image.fromarray(sq).save(REFS / f"{name}_sq1024.png")

# --- Sheet 4: Hero Jacket-ON Front A-Pose ---
bx0, by0, bx1, by1 = find_nonwhite_bbox(s4, thresh=248)
print(f"Sheet 4 bbox: {(bx0, by0, bx1, by1)}")
s4_crop = s4[by0:by1, bx0:bx1]
Image.fromarray(pad_to_canvas(s4_crop, 1536, 2048, pad_ratio=0.05)).save(REFS / "outfit_jacket_on_front.png")
Image.fromarray(pad_to_canvas(s4_crop, 1024, 1024, pad_ratio=0.05)).save(REFS / "outfit_jacket_on_front_sq1024.png")

# --- Sheet 2: Jacket-OFF Front A-Pose + 2x2 Expressions ---
# Find gutter between full-body left panel and 2x2 expression grid on right
col_nw_s2 = np.any(s2 < 246, axis=(0, 2))
white_s2 = [x for x in range(950, 1280) if not col_nw_s2[x]]
s2_split_x = int(np.median(white_s2)) if white_s2 else 1180
print(f"Sheet 2 left/right split x: {s2_split_x}")

s2_body = s2[:, :s2_split_x]
bx0, by0, bx1, by1 = find_nonwhite_bbox(s2_body, thresh=246)
print(f"Sheet 2 Jacket-OFF body bbox: {(bx0, by0, bx1, by1)}")
s2_body_crop = s2_body[by0:by1, bx0:bx1]
Image.fromarray(pad_to_canvas(s2_body_crop, 1536, 2048, pad_ratio=0.05)).save(REFS / "outfit_jacket_off_front.png")
Image.fromarray(pad_to_canvas(s2_body_crop, 1024, 1024, pad_ratio=0.05)).save(REFS / "outfit_jacket_off_front_sq1024.png")

# Find exact 2x2 grid gutters on right side of Sheet 2
s2_grid = s2[:, s2_split_x:]
gx0, gy0, gx1, gy1 = find_nonwhite_bbox(s2_grid, thresh=246)
s2_grid_crop = s2_grid[gy0:gy1, gx0:gx1]
gh, gw = s2_grid_crop.shape[:2]
# Locate inner white cross gutters
mid_x_candidates = [x for x in range(gw//2 - 80, gw//2 + 80) if np.mean(s2_grid_crop[:, x] > 245) > 0.98]
mid_y_candidates = [y for y in range(gh//2 - 80, gh//2 + 80) if np.mean(s2_grid_crop[y, :] > 245) > 0.98]
mx = int(np.median(mid_x_candidates)) if mid_x_candidates else gw // 2
my = int(np.median(mid_y_candidates)) if mid_y_candidates else gh // 2
print(f"Sheet 2 grid size: {gw}x{gh}, mid_x={mx}, mid_y={my}")

def trim_panel(panel: np.ndarray) -> np.ndarray:
    x0, y0, x1, y1 = find_nonwhite_bbox(panel, thresh=248)
    return panel[y0:y1, x0:x1]

expr_neutral = trim_panel(s2_grid_crop[:my, :mx])
expr_wink_r  = trim_panel(s2_grid_crop[:my, mx:])
expr_happy   = trim_panel(s2_grid_crop[my:, :mx])
expr_surp    = trim_panel(s2_grid_crop[my:, mx:].copy())

# --- Clean semi-transparent Gemini 4-point sparkle watermark in expr_surp ---
# Save raw surprised panel temporarily to locate sparkle exact coordinates if needed
sh, sw = expr_surp.shape[:2]
print(f"expr_surp shape: {sw}x{sh}")
# In Sheet 2, the Gemini sparkle is near bottom-right of the entire 2752x1536 image (~120px from right/bottom edge)
# Let's detect the bright semi-transparent diamond star inside bottom-right quadrant of expr_surp
# Specifically around x in [sw-260 : sw-60], y in [sh-250 : sh-40]
# Even better: inspect the exact pixel patch around the sparkle!
# Let's check difference against expr_neutral (same hair/earring background!) in bottom-right corner!
# Wait: expr_neutral and expr_surp have nearly identical outer hair/earring geometry in the bottom-right corner!
# Let's check exact alignment & difference to locate the sparkle mask with sub-pixel accuracy!
nh, nw = expr_neutral.shape[:2]
neutral_resized = cv2.resize(expr_neutral, (sw, sh), interpolation=cv2.INTER_LANCZOS4)
diff_br = np.mean(np.maximum(expr_surp.astype(np.int16) - neutral_resized.astype(np.int16), 0), axis=2)

# Search region where Gemini sparkle sits: viewer-right around cheek/earring bottom-right
# From visual inspection of Sheet 2, the sparkle is on the right side of the surprised face, overlapping the right earring/cheek-lock area (about 68%-82% across width, 62%-82% down height)
roi_x0, roi_x1 = int(sw * 0.62), int(sw * 0.88)
roi_y0, roi_y1 = int(sh * 0.58), int(sh * 0.88)
roi_diff = diff_br[roi_y0:roi_y1, roi_x0:roi_x1]
# Find peak of positive brightness lift
py, px = np.unravel_index(np.argmax(roi_diff), roi_diff.shape)
cx, cy = roi_x0 + int(px), roi_y0 + int(py)
print(f"Detected Gemini sparkle center in expr_surp at ({cx}, {cy}), peak diff={roi_diff[py, px]:.1f}")

# Build an accurate 4-point astroid star mask centered on detected sparkle peak, or threshold positive lift
# First save a diagnostic crop around (cx, cy) so we can verify exact coordinates & clean removal
diag_x0, diag_x1 = max(0, cx - 120), min(sw, cx + 120)
diag_y0, diag_y1 = max(0, cy - 120), min(sh, cy + 120)

# Clean sparkle by sub-pixel aligning expr_neutral to expr_surp in the sparkle ROI
# and copying the crisp un-watermarked earring/hair/cheek pixels from expr_neutral!
# First find exact translation (dx, dy) between expr_neutral and expr_surp using the un-watermarked chin/earring vicinity
# Use the lower-right collar + cheek hair outside the sparkle for template alignment
search_n = cv2.cvtColor(neutral_resized, cv2.COLOR_RGB2GRAY)
search_s = cv2.cvtColor(expr_surp, cv2.COLOR_RGB2GRAY)
# Template from expr_surp just above the sparkle (hair + outer cheek, untouched by sparkle)
t_y0, t_y1 = max(0, cy - 160), max(10, cy - 75)
t_x0, t_x1 = max(0, cx - 60), min(sw, cx + 100)
tmpl = search_s[t_y0:t_y1, t_x0:t_x1]
# Search in neutral within +/- 25px
s_y0, s_y1 = max(0, t_y0 - 25), min(sh, t_y1 + 25)
s_x0, s_x1 = max(0, t_x0 - 25), min(sw, t_x1 + 25)
res = cv2.matchTemplate(search_n[s_y0:s_y1, s_x0:s_x1], tmpl, cv2.TM_CCOEFF_NORMED)
_, max_val, _, max_loc = cv2.minMaxLoc(res)
shift_x = (s_x0 + max_loc[0]) - t_x0
shift_y = (s_y0 + max_loc[1]) - t_y0
print(f"Neutral-to-Surprised alignment shift: ({shift_x}, {shift_y}), corr={max_val:.4f}")

# Warp neutral_resized by (-shift_x, -shift_y) so it aligns 1:1 with expr_surp
M = np.float32([[1, 0, -shift_x], [0, 1, -shift_y]])
neutral_aligned = cv2.warpAffine(neutral_resized, M, (sw, sh), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)

# Build soft feathered 4-point Gemini star mask centered at (cx, cy) covering the full semi-transparent sparkle
yy, xx = np.ogrid[:sh, :sw]
dx_m = np.abs(xx - cx).astype(np.float32)
dy_m = np.abs(yy - cy).astype(np.float32)
R = 72.0
star_dist = (dx_m / R) ** 0.58 + (dy_m / R) ** 0.58
alpha = np.clip((1.18 - star_dist) / 0.25, 0.0, 1.0)
alpha = cv2.GaussianBlur(alpha, (9, 9), 2.0)
mask_u8 = (np.clip(alpha * 255, 0, 255)).astype(np.uint8)

# Composite aligned clean neutral pixels cleanly over the sparkle
alpha3 = alpha[:, :, None]
expr_surp_clean = np.clip(expr_surp.astype(np.float32) * (1.0 - alpha3) + neutral_aligned.astype(np.float32) * alpha3, 0, 255).astype(np.uint8)

Image.fromarray(pad_to_canvas(expr_neutral, 1024, 1024, pad_ratio=0.02)).save(REFS / "expr_neutral.png")
Image.fromarray(pad_to_canvas(expr_wink_r,  1024, 1024, pad_ratio=0.02)).save(REFS / "expr_wink_r.png")
Image.fromarray(pad_to_canvas(expr_happy,   1024, 1024, pad_ratio=0.02)).save(REFS / "expr_happy.png")
Image.fromarray(pad_to_canvas(expr_surp_clean, 1024, 1024, pad_ratio=0.02)).save(REFS / "expr_surprised.png")

# --- Sheet 3: Top-right signature Left-Eye Wink (Wink_L) ---
col_nw_s3 = np.any(s3 < 246, axis=(0, 2))
white_s3 = [x for x in range(950, 1250) if not col_nw_s3[x]]
s3_split_x = int(np.median(white_s3)) if white_s3 else 1080
s3_grid = s3[:, s3_split_x:]
gx0, gy0, gx1, gy1 = find_nonwhite_bbox(s3_grid, thresh=246)
s3_grid_crop = s3_grid[gy0:gy1, gx0:gx1]
gh3, gw3 = s3_grid_crop.shape[:2]
mx3_c = [x for x in range(gw3//2 - 80, gw3//2 + 80) if np.mean(s3_grid_crop[:, x] > 245) > 0.98]
my3_c = [y for y in range(gh3//2 - 80, gh3//2 + 80) if np.mean(s3_grid_crop[y, :] > 245) > 0.98]
mx3 = int(np.median(mx3_c)) if mx3_c else gw3 // 2
my3 = int(np.median(my3_c)) if my3_c else gh3 // 2
expr_wink_l = trim_panel(s3_grid_crop[:my3, mx3:])
Image.fromarray(pad_to_canvas(expr_wink_l, 1024, 1024, pad_ratio=0.02)).save(REFS / "expr_wink_l.png")

# --- Build Gate 0 Verification Contact Sheet (all 10 plates + before/after sparkle crop) ---
def load_thumb(path: Path, w: int, h: int, label: str) -> np.ndarray:
    im = np.array(Image.open(path).convert("RGB"))
    im = pad_to_canvas(im, w, h, pad_ratio=0.02)
    cv2.rectangle(im, (0, 0), (w, 34), (30, 28, 38), -1)
    cv2.putText(im, label, (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (245, 240, 255), 2, cv2.LINE_AA)
    return im

row1 = np.hstack([
    load_thumb(REFS / "body_front.png", 384, 512, "body_front"),
    load_thumb(REFS / "body_threequarter.png", 384, 512, "body_3/4"),
    load_thumb(REFS / "body_back.png", 384, 512, "body_back (no AI badge)"),
    load_thumb(REFS / "outfit_jacket_on_front.png", 384, 512, "jacket_ON_front"),
    load_thumb(REFS / "outfit_jacket_off_front.png", 384, 512, "jacket_OFF_front"),
])
row2 = np.hstack([
    load_thumb(REFS / "expr_neutral.png", 384, 384, "expr_neutral"),
    load_thumb(REFS / "expr_wink_l.png", 384, 384, "expr_wink_l (Sheet3)"),
    load_thumb(REFS / "expr_wink_r.png", 384, 384, "expr_wink_r"),
    load_thumb(REFS / "expr_happy.png", 384, 384, "expr_happy"),
    load_thumb(REFS / "expr_surprised.png", 384, 384, "expr_surprised (clean)"),
])
# Add before/after zoom row of sparkle removal
before_zoom = pad_to_canvas(expr_surp[diag_y0:diag_y1, diag_x0:diag_x1], 384, 384, 0.02)
cv2.putText(before_zoom, "Sparkle BEFORE", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (220, 30, 30), 2, cv2.LINE_AA)
after_zoom = pad_to_canvas(expr_surp_clean[diag_y0:diag_y1, diag_x0:diag_x1], 384, 384, 0.02)
cv2.putText(after_zoom, "Sparkle AFTER", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (20, 160, 40), 2, cv2.LINE_AA)
mask_vis = cv2.cvtColor(mask_u8[diag_y0:diag_y1, diag_x0:diag_x1], cv2.COLOR_GRAY2RGB)
mask_zoom = pad_to_canvas(mask_vis, 384, 384, 0.02)
cv2.putText(mask_zoom, "Inpaint Mask", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (255, 220, 40), 2, cv2.LINE_AA)
blank = np.full((384, 384 * 2, 3), 245, dtype=np.uint8)
row3 = np.hstack([before_zoom, mask_zoom, after_zoom, blank])

sheet = np.vstack([row1, row2, row3])
Image.fromarray(sheet).save(QA / "gate0_refs_verify.png")
print("Saved qa_renders/gate0_refs_verify.png successfully.")
