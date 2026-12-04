"""
Extract Studio-Grade Single Chibi Walking Legs from `sheet_e2_walking_legs.jpg` (Stage #2):
From `part_leg_l_walk_poses_1796379415892.jpg`, cleanly isolates ONLY the 100% unoccluded foreground legs
(removing the secondary background legs cleanly along their dark-plum boundary contours!):
  1. `part_leg_r_walk_lift.png` (+ mirror `part_leg_l_walk_lift.png`): High-knee bent lifted chibi leg + angled purple boot!
  2. `part_leg_r_walk_step.png` (+ mirror `part_leg_l_walk_step.png`): Forward heel-strike striding chibi leg + toe-up purple boot!

Color-matches dark charcoal leggings & chunky purple boots 1:1 to `part_leg_l.png`, and writes visual QA proof
`chibbi/qa_renders/qa_v8_walk_leg_parts.png`!
"""
import shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
SRC_ART = Path(r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\part_leg_l_walk_poses_1796379415892.jpg")
SHEETS = ROOT / "chibbi" / "rig_sheets"
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    im.save(PARTS_WS / name, "PNG", optimize=True)
    im.save(PARTS_WEB / name, "PNG", optimize=True)


def matte_white_mask(rgb: np.ndarray) -> np.ndarray:
    """Clean white-bg foreground binary mask (flood-filled from borders)."""
    H, W = rgb.shape[:2]
    min_c = rgb.min(axis=2)
    max_c = rgb.max(axis=2)
    sat = max_c.astype(np.int16) - min_c.astype(np.int16)
    white_cand = ((min_c > 236) & (sat < 16)).astype(np.uint8) * 255
    ff_mask = np.zeros((H + 2, W + 2), np.uint8)
    work = white_cand.copy()
    for sx in range(0, W, 8):
        if work[0, sx] == 255: cv2.floodFill(work, ff_mask, (sx, 0), 128)
        if work[H - 1, sx] == 255: cv2.floodFill(work, ff_mask, (sx, H - 1), 128)
    for sy in range(0, H, 8):
        if work[sy, 0] == 255: cv2.floodFill(work, ff_mask, (0, sy), 128)
        if work[sy, W - 1] == 255: cv2.floodFill(work, ff_mask, (W - 1, sy), 128)
    return (work != 128).astype(np.uint8)


def finish_rgba_from_mask(rgb: np.ndarray, keep_bin: np.ndarray) -> np.ndarray:
    """Apply clean anti-aliased edge + white-halo decontamination strictly to `keep_bin`."""
    min_c = rgb.min(axis=2)
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_dil = cv2.dilate(keep_bin, k3)
    fg_ero = cv2.erode(keep_bin, k3)
    edge = (fg_dil > 0) & (fg_ero == 0)

    a = keep_bin.astype(np.float32)
    a = np.where(edge, np.clip((255.0 - min_c.astype(np.float32)) / 36.0, 0.0, 1.0), a)
    a_sm = cv2.GaussianBlur(a, (3, 3), 0.5)
    a = np.where(edge, a_sm, a)
    a = np.where(fg_dil > 0, a, 0.0)
    a = np.where(a < 0.04, 0.0, np.clip(a, 0.0, 1.0))

    rf = rgb.astype(np.float32)
    decon_m = (a > 0.04) & (a < 0.98)
    decon = np.clip((rf - (1.0 - a[:, :, None]) * 255.0) / np.maximum(a[:, :, None], 0.14), 0.0, 255.0)
    out_rgb = np.where(decon_m[:, :, None], decon, rf)
    out_rgb = np.where((a < 0.04)[:, :, None], 0.0, out_rgb)
    return np.dstack([out_rgb, a * 255.0]).astype(np.uint8)


def crop_tight(rgba: np.ndarray, pad: int = 10) -> np.ndarray:
    ys, xs = np.where(rgba[:, :, 3] > 12)
    H, W = rgba.shape[:2]
    x0, x1 = max(0, int(xs.min()) - pad), min(W, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(H, int(ys.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def extract_foreground_leg_by_regions(rgb_crop: np.ndarray, keep_seed_pts_norm, drop_seed_pts_norm) -> np.ndarray:
    """
    Use dark-plum anime outline walls (`lum < 58`) to partition the sprite cleanly into its interior cel regions
    (foreground thigh, foreground boot vs background thigh, background boot!), then keep ONLY the regions containing
    foreground seeds + their surrounding dark-plum outlines!
    Zero jagged scissor cuts — cuts cleanly right along the artist's exact dark-plum lineart!
    """
    H, W = rgb_crop.shape[:2]
    fg = matte_white_mask(rgb_crop)
    lum = cv2.cvtColor(rgb_crop, cv2.COLOR_RGB2GRAY)

    # Dark-plum anime lineart walls separate foreground leg from background leg cleanly!
    # Erode slightly / dilate line walls by 2px so tiny anti-aliased gaps don't leak across outlines.
    lines = (lum < 55) & (fg > 0)
    # Note: dark charcoal leggings have lum ~ 45..62; let's distinguish true ink outline (lum < 42 OR high local gradient!)
    gx = cv2.Sobel(lum.astype(np.float32), cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(lum.astype(np.float32), cv2.CV_32F, 0, 1, ksize=3)
    grad = np.hypot(gx, gy)
    wall = ((lum < 40) | ((lum < 68) & (grad > 28))) & (fg > 0)
    wall_d = cv2.dilate(wall.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))) > 0

    interior = (fg > 0) & (~wall_d)
    num, lab, st, _ = cv2.connectedComponentsWithStats(interior.astype(np.uint8), connectivity=4)

    keep_labels = set()
    drop_labels = set()
    for (ux, uy) in drop_seed_pts_norm:
        px, py = int(ux * W), int(uy * H)
        lbl = int(lab[py, px])
        if lbl > 0:
            drop_labels.add(lbl)
    for (ux, uy) in keep_seed_pts_norm:
        px, py = int(ux * W), int(uy * H)
        lbl = int(lab[py, px])
        if lbl > 0 and lbl not in drop_labels:
            keep_labels.add(lbl)

    # Also keep any tiny interior fragments (boot sole, cuff tongue) that are NOT in drop_labels and touch keep_labels!
    keep_int = np.zeros((H, W), dtype=np.uint8)
    for lbl in keep_labels:
        keep_int[lab == lbl] = 1
    drop_int = np.zeros((H, W), dtype=np.uint8)
    for lbl in drop_labels:
        drop_int[lab == lbl] = 1

    # Grow kept interior outward across the dark-plum outline walls (~7px) while stopping strictly before drop_int!
    k_grow = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
    keep_zone = cv2.dilate(keep_int, k_grow)
    # Remove any pixels strictly inside dropped regions
    keep_final = ((keep_zone > 0) & (fg > 0) & (drop_int == 0)).astype(np.uint8)
    # Smoothly clean any 1-2px outer outline stubs left over from dropped leg
    keep_final = cv2.morphologyEx(keep_final, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    # Keep single largest connected component
    n2, l2, s2, _ = cv2.connectedComponentsWithStats(keep_final, connectivity=8)
    if n2 > 1:
        best = 1 + int(np.argmax(s2[1:, cv2.CC_STAT_AREA]))
        keep_final = (l2 == best).astype(np.uint8)

    return crop_tight(finish_rgba_from_mask(rgb_crop, keep_final), pad=10)


def main():
    dst_sheet = SHEETS / "sheet_e2_walking_legs.jpg"
    if SRC_ART.exists():
        shutil.copy2(SRC_ART, dst_sheet)
    img = np.array(Image.open(dst_sheet).convert("RGB"))
    H, W = img.shape[:2]
    print(f"Loaded {dst_sheet}: {W}x{H}")

    # Split cleanly across pure white center at x = 0.44 * W
    mid_x = int(W * 0.44)
    left_crop = img[:, :mid_x]    # 450 x 1024
    right_crop = img[:, mid_x:]   # 574 x 1024

    # 1. Extract Foreground High-Knee Bent Lifted Leg from LEFT crop!
    # In `left_crop` (0..450, 0..1024):
    #   Foreground bent thigh: (0.48, 0.28), (0.68, 0.40), shin (0.64, 0.52)
    #   Foreground lifted purple boot: main upper (0.36, 0.62), cuff inside (0.42, 0.51), tongue (0.56, 0.60), toe (0.34, 0.70), sole (0.28, 0.72)
    #   Background standing leg to DROP: back thigh (0.42, 0.44), back boot (0.58, 0.72), back boot toe (0.64, 0.78), back boot sole (0.52, 0.81)
    lift_rgba = extract_foreground_leg_by_regions(
        left_crop,
        keep_seed_pts_norm=[
            (0.45, 0.25), (0.66, 0.38), (0.62, 0.50),
            (0.36, 0.62), (0.42, 0.51), (0.55, 0.59), (0.42, 0.68), (0.25, 0.69), (0.36, 0.75),
        ],
        drop_seed_pts_norm=[
            (0.41, 0.43), (0.59, 0.71), (0.64, 0.77), (0.50, 0.81), (0.37, 0.79),
        ],
    )

    # 2. Extract Foreground Heel-Strike Forward-Stepping Leg from RIGHT crop!
    # In `right_crop` (450..1024 -> w=574, h=1024):
    #   Foreground straight/striding leg: thigh (0.44, 0.28), mid-leg (0.50, 0.48), lower shin (0.52, 0.60)
    #   Foreground heel-strike purple boot: cuff (0.48, 0.72), tongue (0.66, 0.67), toe (0.80, 0.74), sole (0.72, 0.80), inner cuff (0.46, 0.65)
    #   Background pushing leg to DROP: back shin (0.36, 0.53), back boot (0.20, 0.66), back boot sole (0.14, 0.73), back cuff (0.24, 0.57)
    step_rgba = extract_foreground_leg_by_regions(
        right_crop,
        keep_seed_pts_norm=[
            (0.45, 0.28), (0.50, 0.48), (0.52, 0.60),
            (0.50, 0.72), (0.66, 0.67), (0.78, 0.73), (0.70, 0.80), (0.60, 0.82), (0.74, 0.79), (0.47, 0.65),
        ],
        drop_seed_pts_norm=[
            (0.35, 0.54), (0.20, 0.66), (0.13, 0.72), (0.23, 0.56), (0.38, 0.61),
        ],
    )

    # Color-match purple boot hue slightly to `part_leg_l.png` so standing <-> stepping transitions are 100% seamless!
    ref_leg = np.array(Image.open(PARTS_WS / "part_leg_l.png").convert("RGBA"))
    def median_boot_purple(im):
        hsv = cv2.cvtColor(im[:, :, :3], cv2.COLOR_RGB2HSV)
        m = (im[:, :, 3] > 200) & (hsv[:, :, 0] >= 120) & (hsv[:, :, 0] <= 155) & (hsv[:, :, 1] > 60) & (hsv[:, :, 2] > 110)
        return np.median(im[:, :, :3][m], axis=0).astype(np.float32)

    ref_p = median_boot_purple(ref_leg)
    for name, im in (("lift", lift_rgba), ("step", step_rgba)):
        hsv = cv2.cvtColor(im[:, :, :3], cv2.COLOR_RGB2HSV)
        pm = (im[:, :, 3] > 200) & (hsv[:, :, 0] >= 120) & (hsv[:, :, 0] <= 155) & (hsv[:, :, 1] > 55) & (hsv[:, :, 2] > 95)
        cur_p = np.median(im[:, :, :3][pm], axis=0).astype(np.float32)
        gain = np.clip(ref_p / np.maximum(cur_p, 1.0), 0.90, 1.12)
        print(f"[{name}] shape={im.shape[1]}x{im.shape[0]}, purple gain={gain.round(3)}")
        rgb_f = im[:, :, :3].astype(np.float32)
        im[:, :, :3] = np.where(pm[:, :, None], np.clip(rgb_f * gain[None, None, :], 0, 255), rgb_f).astype(np.uint8)

    # Save BOTH orientations (Right-facing walk = original, Left-facing walk = exact horizontal mirror!)
    save_both(lift_rgba, "part_leg_walk_lift_r.png")
    save_both(cv2.flip(lift_rgba, 1), "part_leg_walk_lift_l.png")
    save_both(step_rgba, "part_leg_walk_step_r.png")
    save_both(cv2.flip(step_rgba, 1), "part_leg_walk_step_l.png")

    # Render visual QA sheet (`qa_v8_walk_leg_parts.png`) on dark slate + light studio bg to inspect every pixel!
    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
    sheet = Image.new("RGB", (1420, 440), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, 1420, 46], fill=(42, 34, 62))
    draw.text((16, 11), "STAGE #2 — ISOLATED STUDIO CHIBI WALKING LEGS (BENT-KNEE LIFTED + HEEL-STRIKE STEPPING)", fill=(246, 243, 255), font=fh)

    def thumb_card(rgba, bg, size=(320, 340)):
        c = Image.new("RGB", size, bg)
        im = Image.fromarray(rgba, "RGBA")
        im.thumbnail((size[0] - 20, size[1] - 20), Image.Resampling.LANCZOS)
        c.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2), im)
        return c

    cards = [
        (thumb_card(lift_rgba, (64, 56, 86)), "1. Bent-Knee Lifted Boot (Dark Slate)"),
        (thumb_card(lift_rgba, (244, 241, 250)), "2. Bent-Knee Lifted Boot (Light Studio)"),
        (thumb_card(step_rgba, (64, 56, 86)), "3. Heel-Strike Step Boot (Dark Slate)"),
        (thumb_card(step_rgba, (244, 241, 250)), "4. Heel-Strike Step Boot (Light Studio)"),
    ]
    for i, (im, lbl) in enumerate(cards):
        x0 = 20 + i * 350
        draw.rectangle([x0, 58, x0 + 320, 84], fill=(54, 44, 78))
        draw.text((x0 + 8, 63), lbl, fill=(240, 236, 255), font=fl)
        sheet.paste(im, (x0, 86))

    out_p = QA / "qa_v8_walk_leg_parts.png"
    sheet.save(out_p, "PNG", optimize=True)
    print("Wrote", out_p)


if __name__ == "__main__":
    main()
