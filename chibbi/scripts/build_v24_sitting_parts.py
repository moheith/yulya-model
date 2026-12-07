"""
Extract & color-calibrate cozy sitting arms (`part_arm_sit_l/r.png`) and
forward-kicked foreshortened sitting legs (`part_leg_sit_kick_l/r.png`)
from `sheet_e14_flow_sitting_parts.png`.

Calibrates hoodie purple -> exact `part_torso.png` purple (159, 102, 211),
skin -> exact `part_face_base.png` peach (253, 221, 210), and boot purple ->
exact `part_leg_l.png` boot purple.
"""
import os
import shutil
from collections import deque
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"c:\Users\adith\OneDrive\Desktop\mayur\3D works\character\chibbi"
SHEET = os.path.join(ROOT, "rig_sheets", "sheet_e14_flow_sitting_parts.png")
RIG_DIR = os.path.join(ROOT, "rig_parts")
PUB_DIR = os.path.join(ROOT, "web_yulya_chibi", "public", "rig_parts")
QA_DIR = r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\scratch"

# Canonical target RGB palette verified across Yulya's rig
TARGET_HOODIE = np.array([159.0, 102.0, 211.0])
TARGET_SKIN = np.array([253.0, 221.0, 210.0])


def remove_white_bg(rgb):
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int16), rgb[:, :, 1].astype(np.int16), rgb[:, :, 2].astype(np.int16)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    lum = (r + g + b) / 3.0
    is_bg = (lum >= 232) & (sat <= 16)

    vis = np.zeros((h, w), dtype=np.uint8)
    q = deque()
    for x in range(w):
        if is_bg[0, x]: vis[0, x] = 1; q.append((0, x))
        if is_bg[h - 1, x]: vis[h - 1, x] = 1; q.append((h - 1, x))
    for y in range(h):
        if is_bg[y, 0]: vis[y, 0] = 1; q.append((y, 0))
        if is_bg[y, w - 1]: vis[y, w - 1] = 1; q.append((y, w - 1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and is_bg[ny, nx]:
                vis[ny, nx] = 1
                q.append((ny, nx))

    fg = (vis == 0).astype(np.uint8)
    # Keep largest connected component
    n_lbl, lbls, stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    if n_lbl > 1:
        best = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = (lbls == best).astype(np.uint8)

    eroded = cv2.erode(fg, np.ones((3, 3), np.uint8), iterations=1)
    edge = (fg == 1) & (eroded == 0)
    alpha = (fg * 255).astype(np.float32)
    out_rgb = rgb.astype(np.float32).copy()

    ey, ex = np.where(edge)
    el = lum[ey, ex]
    es = sat[ey, ex]
    fringe = (el > 185) & (es < 26)
    if np.any(fringe):
        wy, wx = ey[fringe], ex[fringe]
        frac = np.clip((242.0 - lum[wy, wx]) / 70.0, 0.0, 1.0)
        alpha[wy, wx] = frac * 255.0
        out_rgb[wy, wx] = out_rgb[wy, wx] * 0.50 + np.array([78.0, 52.0, 108.0]) * 0.50

    a_blur = cv2.GaussianBlur(alpha, (3, 3), 0.6)
    alpha = np.where(eroded == 1, 255.0, np.where(fg == 1, a_blur, 0.0))
    return np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)])


def tighten(rgba, pad=6):
    ys, xs = np.where(rgba[:, :, 3] > 20)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    return rgba[y0:y1, x0:x1].copy()


def calibrate_arm_colors(rgba):
    """Shift purple sleeve & peach hand pixels to exact canonical Yulya RGB."""
    arr = rgba.astype(np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    solid = a > 200

    # 1. Hoodie purple pixels: B > G + 25, R > G + 15, mid-high lum (not dark outline)
    hoodie_mask = solid & (b > g + 22) & (r > g + 12) & (r > 105) & (r < 215) & (b > 150)
    if np.sum(hoodie_mask) > 50:
        med = np.median(arr[hoodie_mask, :3], axis=0)
        delta = TARGET_HOODIE - med
        print(f"  Arm hoodie median before={med.round(1)} -> delta={delta.round(1)}")
        # Apply smoothly to all purple sleeve pixels (including shaded purple folds)
        all_purple = (a > 10) & (b > g + 14) & (r > g + 6) & (r > 85) & (b > 115)
        m = cv2.GaussianBlur(all_purple.astype(np.float32), (3, 3), 0.7)
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + delta[c] * m, 0, 255)

    # 2. Peach hand skin pixels: R > 210, G > 175, B > 155, R >= G >= B - 5
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    skin_mask = solid & (r > 215) & (g > 175) & (b > 150) & ((r - b) > 15) & (g >= b - 4)
    if np.sum(skin_mask) > 30:
        med_s = np.median(arr[skin_mask, :3], axis=0)
        delta_s = TARGET_SKIN - med_s
        print(f"  Arm skin   median before={med_s.round(1)} -> delta={delta_s.round(1)}")
        all_skin = (a > 10) & (r > 180) & (g > 140) & ((r - b) > 12) & (r > g)
        ms = cv2.GaussianBlur(all_skin.astype(np.float32), (3, 3), 0.7)
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + delta_s[c] * ms, 0, 255)

    return np.clip(arr, 0, 255).astype(np.uint8)


def calibrate_boot_purple(rgba, ref_boot_rgb):
    arr = rgba.astype(np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    solid = a > 200
    purple = solid & (b > g + 22) & (r > g + 12) & (r > 105) & (b > 150)
    if np.sum(purple) > 50:
        med = np.median(arr[purple, :3], axis=0)
        delta = ref_boot_rgb - med
        print(f"  Boot purple median before={med.round(1)} -> target={ref_boot_rgb.round(1)} delta={delta.round(1)}")
        all_p = (a > 10) & (b > g + 14) & (r > g + 6) & (r > 85) & (b > 115)
        m = cv2.GaussianBlur(all_p.astype(np.float32), (3, 3), 0.7)
        for c in range(3):
            arr[:, :, c] = np.clip(arr[:, :, c] + delta[c] * m, 0, 255)
    return np.clip(arr, 0, 255).astype(np.uint8)


def measure_ref_boot_purple():
    leg_ref = np.array(Image.open(os.path.join(PUB_DIR, "part_leg_l.png")).convert("RGBA")).astype(np.float32)
    r, g, b, a = leg_ref[:, :, 0], leg_ref[:, :, 1], leg_ref[:, :, 2], leg_ref[:, :, 3]
    m = (a > 200) & (b > g + 22) & (r > g + 12) & (r > 105) & (b > 150)
    return np.median(leg_ref[m, :3], axis=0)


def main():
    sheet = np.array(Image.open(SHEET).convert("RGB"))
    H, W, _ = sheet.shape
    print(f"Loaded sheet: {W}x{H}")

    # 2x2 quadrants
    q_arm_l = sheet[0:H // 2, 0:W // 2]
    q_arm_r = sheet[0:H // 2, W // 2:W]
    q_leg_kick = sheet[H // 2:H, W // 2:W]

    ref_boot = measure_ref_boot_purple()
    print("Reference boot purple:", ref_boot.round(1))

    # 1. Extract cozy sitting arms (L and R)
    print("Processing sit_arm_l...")
    arm_l = tighten(calibrate_arm_colors(remove_white_bg(q_arm_l)), pad=6)
    print("Processing sit_arm_r...")
    arm_r = tighten(calibrate_arm_colors(remove_white_bg(q_arm_r)), pad=6)

    # Measure shoulder cap pivots (top 14% alpha center X/Y)
    for name, arr in (("part_arm_sit_l.png", arm_l), ("part_arm_sit_r.png", arm_r)):
        ah, aw = arr.shape[:2]
        ys, xs = np.where(arr[:, :, 3] > 128)
        top_cut = ys.min() + int((ys.max() - ys.min()) * 0.14)
        top_xs = xs[ys <= top_cut]
        piv_u = float(np.median(top_xs)) / aw
        piv_v = float(ys.min() + (ys.max() - ys.min()) * 0.10) / ah
        print(f"  {name}: size={aw}x{ah}, aspect={aw/ah:.4f}, shoulder piv=({piv_u:.3f}, {piv_v:.3f})")

    # 2. Extract forward-kicked sitting leg (from Bottom-Right, rotated slightly so hip/knee is at top-left and boot kicks forward-down-right!)
    print("Processing sit_leg_kick...")
    kick_raw = tighten(calibrate_boot_purple(remove_white_bg(q_leg_kick), ref_boot), pad=6)
    # Trim the far-left horizontal thigh tail slightly only? Actually the rounded dark-gray thigh/knee hides right behind the purple hoodie hem!
    # Rotate +18 deg CCW so the thigh enters vertically-ish from under the hoodie hem and the boot kicks forward-upward cleanly!
    kick_im = Image.fromarray(kick_raw, "RGBA").rotate(-20, resample=Image.BICUBIC, expand=True)
    kick_r = tighten(np.array(kick_im), pad=6)
    kick_l = np.ascontiguousarray(kick_r[:, ::-1, :])

    for name, arr in (("part_leg_sit_kick_r.png", kick_r), ("part_leg_sit_kick_l.png", kick_l)):
        kh, kw = arr.shape[:2]
        ys, xs = np.where(arr[:, :, 3] > 128)
        top_cut = ys.min() + int((ys.max() - ys.min()) * 0.22)
        top_xs = xs[ys <= top_cut]
        piv_u = float(np.median(top_xs)) / kw
        piv_v = float(ys.min() + (ys.max() - ys.min()) * 0.16) / kh
        print(f"  {name}: size={kw}x{kh}, aspect={kw/kh:.4f}, hip piv=({piv_u:.3f}, {piv_v:.3f})")

    # Save & sync 1:1 to both rig_parts and public/rig_parts
    outputs = {
        "part_arm_sit_l.png": arm_l,
        "part_arm_sit_r.png": arm_r,
        "part_leg_sit_kick_l.png": kick_l,
        "part_leg_sit_kick_r.png": kick_r,
    }
    for fname, arr in outputs.items():
        p1 = os.path.join(RIG_DIR, fname)
        p2 = os.path.join(PUB_DIR, fname)
        Image.fromarray(arr, "RGBA").save(p1)
        shutil.copy2(p1, p2)
        print(f"Saved & synced: {fname}")

    # Build macro QA sheet on light lilac backdrop
    qa = Image.new("RGB", (880, 440), (242, 238, 255))
    dr = ImageDraw.Draw(qa)
    items = [
        ("sit_arm_l", arm_l),
        ("sit_arm_r", arm_r),
        ("sit_leg_kick_l", kick_l),
        ("sit_leg_kick_r", kick_r),
    ]
    for i, (lbl, arr) in enumerate(items):
        im = Image.fromarray(arr, "RGBA")
        im.thumbnail((200, 380), Image.LANCZOS)
        gx = i * 220 + (220 - im.width) // 2
        gy = 36 + (390 - im.height) // 2
        qa.paste(im, (gx, gy), im)
        dr.rectangle([i * 220 + 6, 6, i * 220 + 145, 28], fill=(35, 18, 68))
        dr.text((i * 220 + 12, 10), lbl, fill=(255, 255, 255))
    qa_out = os.path.join(QA_DIR, "qa_v24_sitting_parts.png")
    qa.save(qa_out)
    print("Saved QA sheet:", qa_out)


if __name__ == "__main__":
    main()
