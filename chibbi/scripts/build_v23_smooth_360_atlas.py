"""
Build a seamless, zero-ghosting 48-angle (every 7.5 deg) 360-degree turnaround atlas
for Chibi Yulya from the verified Flow studio turntable video (`preview_turntable_360.mp4`).

Outputs:
  - `chibbi/rig_parts/turn_360_atlas.png` (8x6 grid, 448x576 per cell -> 3584x3456 RGBA)
  - `chibbi/web_yulya_chibi/public/rig_parts/turn_360_atlas.png` (synced 1:1)
  - Verification QA sheet in scratch dir for visual inspection before wiring.
"""
import os
import shutil
from collections import deque
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"c:\Users\adith\OneDrive\Desktop\mayur\3D works\character\chibbi"
VIDEO_PATH = os.path.join(ROOT, "rig_sheets", "preview_turntable_360.mp4")
OUT_RIG = os.path.join(ROOT, "rig_parts", "turn_360_atlas.webp")
OUT_PUB = os.path.join(ROOT, "web_yulya_chibi", "public", "rig_parts", "turn_360_atlas.webp")
QA_DIR = r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\scratch"

N_ANGLES = 48
COLS, ROWS = 8, 6
CELL_W, CELL_H = 512, 576

# Verified cardinal angle -> video frame index landmarks from turntable_landmarks.png:
#   0 deg = #10, +90 deg (right profile) = #41, 180 deg (pure back) = #82,
#   270 deg (-90 left profile) = #123, 360 deg (front return) = #166
LANDMARKS = [(0.0, 10.0), (90.0, 41.0), (180.0, 82.0), (270.0, 123.0), (360.0, 166.0)]


def angle_to_frame(deg):
    d = deg % 360.0
    for i in range(len(LANDMARKS) - 1):
        a0, f0 = LANDMARKS[i]
        a1, f1 = LANDMARKS[i + 1]
        if a0 <= d <= a1:
            u = (d - a0) / (a1 - a0)
            return int(round(f0 + u * (f1 - f0)))
    return int(round(LANDMARKS[0][1]))


def remove_white_bg_clean(rgb):
    """
    Flood-fill background removal from all 4 borders + soft floor shadow cleanup,
    preserving interior white eye sclera & hair shines 100% opaque, with anti-aliased edge de-fringing.
    """
    h, w, _ = rgb.shape
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = mx - mn
    lum = (r + g + b) / 3.0

    # Pure white / near-white neutral studio backdrop (and faint neutral gray studio floor shadow)
    is_bg_cand = (lum >= 218) & (sat <= 20)

    visited = np.zeros((h, w), dtype=np.uint8)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x]:
            visited[0, x] = 1
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            visited[h - 1, x] = 1
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0]:
            visited[y, 0] = 1
            q.append((y, 0))
        if is_bg_cand[y, w - 1]:
            visited[y, w - 1] = 1
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_cand[ny, nx]:
                visited[ny, nx] = 1
                q.append((ny, nx))

    # Also catch isolated enclosed white gaps between legs / twin-tail loops (bright neutral >= 236, sat <= 10)
    # EXCLUDING the face/eye region (y in 20%..52% of frame height, center x) so sclera is NEVER touched!
    inner_gap = (lum >= 238) & (sat <= 10) & (visited == 0)
    face_protect = np.zeros((h, w), dtype=bool)
    face_protect[int(h * 0.22):int(h * 0.50), int(w * 0.30):int(w * 0.70)] = True
    inner_gap = inner_gap & (~face_protect)

    # Keep only connected components of inner_gap larger than 35 px (ignores tiny hair specular dots)
    num_lbl, lbl_map, stats, _ = cv2.connectedComponentsWithStats(inner_gap.astype(np.uint8), connectivity=4)
    for lbl in range(1, num_lbl):
        if stats[lbl, cv2.CC_STAT_AREA] >= 35:
            visited[lbl_map == lbl] = 1

    fg = (visited == 0).astype(np.uint8)

    # Keep only the largest foreground connected component (drops stray dust/watermark pixels)
    num_fg, fg_map, fg_stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    if num_fg > 1:
        areas = fg_stats[1:, cv2.CC_STAT_AREA]
        best_lbl = 1 + int(np.argmax(areas))
        fg = (fg_map == best_lbl).astype(np.uint8)

    # Smooth 1-px anti-aliased edge alpha + white-halo de-fringing
    alpha = (fg * 255).astype(np.float32)
    # Identify 1px inner border touching background
    eroded = cv2.erode(fg, np.ones((3, 3), np.uint8), iterations=1)
    edge = (fg == 1) & (eroded == 0)

    out_rgb = rgb.astype(np.float32).copy()
    # Soften bright white-blended anti-aliased edge pixels so there is zero white halo on pastel backgrounds
    edge_lum = lum[edge]
    edge_sat = sat[edge]
    white_fringe = (edge_lum > 185) & (edge_sat < 28)
    if np.any(white_fringe):
        ey, ex = np.where(edge)
        wy, wx = ey[white_fringe], ex[white_fringe]
        # Reduce alpha proportionally to whiteness & darken slightly toward dark-purple anime outline
        frac = np.clip((242.0 - lum[wy, wx]) / 75.0, 0.0, 1.0)
        alpha[wy, wx] = frac * 255.0
        out_rgb[wy, wx] = out_rgb[wy, wx] * 0.55 + np.array([78.0, 56.0, 112.0]) * 0.45

    # Mild 0.6px Gaussian alpha feather on edges only (keeps interior 100% solid 255)
    alpha_blur = cv2.GaussianBlur(alpha, (3, 3), 0.65)
    alpha = np.where(eroded == 1, 255.0, np.where(fg == 1, alpha_blur, 0.0))

    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), np.clip(alpha, 0, 255).astype(np.uint8)])
    return rgba


def fix_crown_peach_artifact(rgba):
    """
    Fix Veo's faint warm-peach crown artifact on the top 22% of the head in side/3-4 views,
    mapping warm orange/peach pixels strictly in the upper crown back to Yulya's lavender hair.
    """
    h, w, _ = rgba.shape
    a = rgba[:, :, 3]
    ys = np.where(a > 128)[0]
    if len(ys) == 0:
        return rgba
    y_top = int(ys.min())
    y_bot = int(ys.max())
    char_h = max(1, y_bot - y_top)

    # Restrict strictly to upper crown band (above eyes & ears: top 18% of character height)
    y0 = y_top
    y1 = min(h, y_top + int(char_h * 0.19))

    roi = rgba[y0:y1, :, :].astype(np.float32)
    r, g, b, al = roi[:, :, 0], roi[:, :, 1], roi[:, :, 2], roi[:, :, 3]
    # Warm peach/orange/yellow pixels have R significantly above B and G above B
    warm_mask = (al > 40) & (r > 155) & ((r - b) > 18) & ((g - b) > 6)
    if np.any(warm_mask):
        # Preserve local brightness while re-tinting to Yulya's exact lavender hair hue (R=206, G=168, B=246)
        lum = (0.299 * r + 0.587 * g + 0.114 * b) / 192.0
        target_r = np.clip(206.0 * lum, 70, 248)
        target_g = np.clip(168.0 * lum, 50, 232)
        target_b = np.clip(246.0 * lum, 95, 255)
        # Soft feather mask so transition into lavender hair is completely invisible
        m = cv2.GaussianBlur(warm_mask.astype(np.float32), (5, 5), 1.2)
        m = np.clip(m * 1.4, 0.0, 1.0)
        roi[:, :, 0] = r * (1.0 - m) + target_r * m
        roi[:, :, 1] = g * (1.0 - m) + target_g * m
        roi[:, :, 2] = b * (1.0 - m) + target_b * m
        rgba[y0:y1, :, :3] = np.clip(roi[:, :, :3], 0, 255).astype(np.uint8)
    return rgba


def measure_character_metrics(rgba):
    """Measure exact boot sole bottom Y, character top Y, and spine/boot horizontal center X."""
    h, w, _ = rgba.shape
    a = rgba[:, :, 3] > 128
    ys, xs = np.where(a)
    y_top = int(ys.min())
    y_bot = int(ys.max())
    # Boot region (bottom 15% of character height) gives the exact vertical spin axis!
    boot_y0 = y_bot - int((y_bot - y_top) * 0.14)
    boot_xs = xs[ys >= boot_y0]
    x_boot = float(np.median(boot_xs)) if len(boot_xs) > 0 else float(np.median(xs))
    # Head/torso center (top 55% of character height, trimmed 25%-75% quantile to ignore twin-tail swing)
    body_xs = xs[(ys >= y_top + int((y_bot - y_top) * 0.10)) & (ys <= y_top + int((y_bot - y_top) * 0.65))]
    x_body = float(np.median(body_xs)) if len(body_xs) > 0 else x_boot
    x_axis = 0.65 * x_boot + 0.35 * x_body
    return y_top, y_bot, x_axis


def main():
    cap = cv2.VideoCapture(VIDEO_PATH)
    assert cap.isOpened(), f"Failed to open {VIDEO_PATH}"
    vw = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    vh = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    # Tight horizontal crop around centered character (extra wide margin so 0/180 deg twin-tails never clip!)
    crop_x0 = int(vw * 0.21)
    crop_x1 = int(vw * 0.79)

    raw_frames = []
    metrics = []
    frame_indices = [angle_to_frame(i * (360.0 / N_ANGLES)) for i in range(N_ANGLES)]
    print(f"Extracting {N_ANGLES} angles from {VIDEO_PATH} ({vw}x{vh})...")
    print("Frame map (every 6th = 45 deg):", [(i * 7.5, frame_indices[i]) for i in range(0, N_ANGLES, 6)])

    for i, fidx in enumerate(frame_indices):
        cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
        ok, bgr = cap.read()
        assert ok, f"Failed reading frame {fidx}"
        rgb = cv2.cvtColor(bgr[:, crop_x0:crop_x1], cv2.COLOR_BGR2RGB)
        rgba = remove_white_bg_clean(rgb)
        rgba = fix_crown_peach_artifact(rgba)
        y_top, y_bot, x_axis = measure_character_metrics(rgba)
        raw_frames.append(rgba)
        metrics.append((y_top, y_bot, x_axis))
    cap.release()

    # Circularly smooth x_axis and y_bot to remove any 1-pixel frame jitter while preserving exact grounding
    y_tops = np.array([m[0] for m in metrics], dtype=np.float64)
    y_bots = np.array([m[1] for m in metrics], dtype=np.float64)
    x_axes = np.array([m[2] for m in metrics], dtype=np.float64)
    heights = y_bots - y_tops
    median_h = float(np.median(heights))

    # Circular 5-tap Gaussian smoothing on x_axis (keeps spin axis rock-steady!)
    kern = np.array([0.1, 0.2, 0.4, 0.2, 0.1])
    x_smooth = np.convolve(np.pad(x_axes, 2, mode="wrap"), kern, mode="valid")
    # Pin exact boot sole per frame (no vertical bounce!)
    y_bot_smooth = np.convolve(np.pad(y_bots, 2, mode="wrap"), np.array([0.15, 0.2, 0.3, 0.2, 0.15]), mode="valid")

    # Target character height inside 512x576 cell: 520px tall guarantees 0px border clip on all 48 angles (even widest 180 deg twin-tails!)
    target_h = 520.0
    scale = target_h / median_h
    dst_foot_y = CELL_H - 10.0
    dst_cx = CELL_W * 0.5

    print(f"Median raw char height: {median_h:.1f}px -> uniform scale={scale:.4f} (cell {CELL_W}x{CELL_H})")
    print(f"Height min/max: {heights.min():.1f}..{heights.max():.1f}, x_axis min/max: {x_axes.min():.1f}..{x_axes.max():.1f}")

    atlas = Image.new("RGBA", (COLS * CELL_W, ROWS * CELL_H), (0, 0, 0, 0))
    qa_cells = []

    for i, rgba in enumerate(raw_frames):
        sh, sw = rgba.shape[:2]
        nw = int(round(sw * scale))
        nh = int(round(sh * scale))
        # High-quality Lanczos resize on premultiplied RGBA to prevent dark/white edge fringe
        rgb_f = rgba[:, :, :3].astype(np.float32)
        a_f = rgba[:, :, 3:4].astype(np.float32) / 255.0
        pm = np.dstack([rgb_f * a_f, rgba[:, :, 3].astype(np.float32)])
        pm_rs = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1.0 else cv2.INTER_LANCZOS4)
        a_rs = np.clip(pm_rs[:, :, 3:4], 0.0, 255.0)
        safe_a = np.maximum(a_rs / 255.0, 1e-4)
        rgb_rs = np.where(a_rs > 1.0, pm_rs[:, :, :3] / safe_a, 0.0)
        rs_rgba = np.dstack([np.clip(rgb_rs, 0, 255).astype(np.uint8), a_rs[:, :, 0].astype(np.uint8)])

        # Compute exact paste offset so boot sole lands at dst_foot_y and spin axis at dst_cx
        dx = int(round(dst_cx - x_smooth[i] * scale))
        dy = int(round(dst_foot_y - y_bot_smooth[i] * scale))

        cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
        cell.paste(Image.fromarray(rs_rgba, "RGBA"), (dx, dy))

        col = i % COLS
        row = i // COLS
        atlas.paste(cell, (col * CELL_W, row * CELL_H))

        if i % 3 == 0:
            qa_cells.append((i, i * (360.0 / N_ANGLES), cell))

    os.makedirs(os.path.dirname(OUT_RIG), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_PUB), exist_ok=True)
    atlas.save(OUT_RIG, "WEBP", quality=94, method=4)
    shutil.copy2(OUT_RIG, OUT_PUB)
    print(f"Saved 48-angle 360 atlas: {OUT_RIG} ({atlas.size}, {os.path.getsize(OUT_RIG)/1024:.0f} KB)")

    # Verify zero twin-tail clipping on left/right cell borders across all 48 cells
    clipped = []
    arr = np.array(atlas)
    for i in range(N_ANGLES):
        c0 = (i % COLS) * CELL_W
        r0 = (i // COLS) * CELL_H
        sub_a = arr[r0:r0 + CELL_H, c0:c0 + CELL_W, 3]
        if sub_a[:, 0].max() > 20 or sub_a[:, -1].max() > 20 or sub_a[0, :].max() > 20:
            clipped.append(i)
    print(f"Border-clipped cells across all 48 angles: {clipped}")

    # Build visual QA sheet on light lilac studio backdrop with exact floor line & spine axis crosshair!
    qa_w, qa_h = 224, 288
    qa_grid = Image.new("RGB", (qa_w * 4, qa_h * 4), (244, 240, 255))
    dr = ImageDraw.Draw(qa_grid)
    for k, (idx, deg, cell) in enumerate(qa_cells[:16]):
        gx = (k % 4) * qa_w
        gy = (k // 4) * qa_h
        thumb = cell.resize((qa_w, qa_h), Image.LANCZOS)
        qa_grid.paste(thumb, (gx, gy), thumb)
        # Draw alignment guides (exact foot line & center spine axis)
        foot_line_y = gy + int(round(dst_foot_y * (qa_h / CELL_H)))
        dr.line([(gx, foot_line_y), (gx + qa_w, foot_line_y)], fill=(120, 80, 220), width=1)
        dr.line([(gx + qa_w // 2, gy), (gx + qa_w // 2, gy + qa_h)], fill=(190, 170, 240), width=1)
        dr.rectangle([gx, gy, gx + 88, gy + 20], fill=(35, 18, 68))
        dr.text((gx + 5, gy + 4), f"#{idx} {deg:.0f}deg", fill=(255, 255, 255))
    qa_path = os.path.join(QA_DIR, "qa_360_atlas_16views.png")
    qa_grid.save(qa_path)
    print("Saved QA sheet:", qa_path)


if __name__ == "__main__":
    main()
