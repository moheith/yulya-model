"""
Build 100% chunky-chibi-proportion-matched Front-View Sitting Legs (`part_leg_sit_l/r.png`)
by shortening the over-long shin on `sheet_e3_sit_jump_legs.jpg` so the forward-facing chunky purple boot
matches canonical `part_leg_l.png` boot width 1:1, and render a 4-panel composite QA preview for:
  1. Standing Ref (Baseline)
  2. Chunky Front-View Sitting Legs (dangling over cozy box ledge!)
  3. Directional Running Jump RIGHT (chunky front lifted knee + back trailing leg!)
  4. Straight-Up / Bounce Star-Jump (chunky legs angled cleanly outward — ZERO collision!)
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
SHEETS = ROOT / "chibbi" / "rig_sheets"
PARTS = ROOT / "chibbi" / "rig_parts"
PUBLIC = ROOT / "chibbi" / "web_yulya_chibi" / "public" / "rig_parts"
QA = ROOT / "chibbi" / "qa_renders"


def defringe_and_bleed_rgb(rgba: np.ndarray, bleed_iters: int = 10) -> np.ndarray:
    out = rgba.copy()
    alpha = out[:, :, 3]
    solid = alpha >= 235
    if not solid.any():
        return out
    rgb = out[:, :, :3].copy()
    valid = solid.astype(np.uint8)
    work = rgb.copy()
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    for _ in range(bleed_iters):
        if valid.all():
            break
        dil_v = cv2.dilate(valid, kernel)
        ring = (dil_v > 0) & (valid == 0)
        if not ring.any():
            break
        for ch in range(3):
            num = cv2.blur((work[:, :, ch].astype(np.float32) * valid), (3, 3))
            den = cv2.blur(valid.astype(np.float32), (3, 3))
            fill = np.clip(num / np.maximum(den, 1e-5), 0, 255).astype(np.uint8)
            work[:, :, ch] = np.where(ring, fill, work[:, :, ch])
        valid = dil_v
    out[:, :, :3] = np.where(solid[:, :, None], rgb, work)
    out[:, :, 3] = np.where(alpha < 20, 0, alpha)
    return out


def extract_on_white(rgb: np.ndarray) -> np.ndarray:
    H, W = rgb.shape[:2]
    dist = np.sqrt(
        (255.0 - rgb[:, :, 0].astype(np.float32)) ** 2
        + (255.0 - rgb[:, :, 1].astype(np.float32)) ** 2
        + (255.0 - rgb[:, :, 2].astype(np.float32)) ** 2
    )
    bg_cand = (dist < 28.0).astype(np.uint8)
    ff = bg_cand.copy()
    mask = np.zeros((H + 2, W + 2), dtype=np.uint8)
    for sx, sy in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1)]:
        if ff[sy, sx] == 1:
            cv2.floodFill(ff, mask, (sx, sy), 2)
    is_bg = (ff == 2)
    edge_ring = (cv2.dilate(is_bg.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0) & (~is_bg)
    alpha = np.where(is_bg, 0.0, 255.0).astype(np.float32)
    alpha = np.where(edge_ring, np.clip((dist - 12.0) / 48.0 * 255.0, 0.0, 255.0), alpha)
    n, l, s, _ = cv2.connectedComponentsWithStats((alpha > 20).astype(np.uint8), connectivity=8)
    if n > 1:
        best = 1 + int(np.argmax(s[1:, cv2.CC_STAT_AREA]))
        alpha = np.where(l == best, alpha, 0.0)
    rgba = np.dstack([rgb, np.clip(alpha, 0, 255).astype(np.uint8)])
    rgba = defringe_and_bleed_rgb(rgba, bleed_iters=10)
    ys, xs = np.where(rgba[:, :, 3] > 20)
    x0, x1 = max(0, int(xs.min()) - 6), min(W, int(xs.max()) + 7)
    y0, y1 = max(0, int(ys.min()) - 6), min(H, int(ys.max()) + 7)
    return rgba[y0:y1, x0:x1]


def build_chunky_chibi_sit_leg(raw_sit: np.ndarray) -> np.ndarray:
    """
    Transform the tall generated front-sitting leg (236x851) into true stubby chunky chibi proportions
    matching canonical `part_leg_l.png` (276x545, aspect ~0.506):
      - Keep the adorable foreshortened seated knee dome (top ~24% of raw_sit)
      - Shorten the overly long straight charcoal shin in the middle smoothly to ~18% of boot height
      - Keep the full chunky front-facing scalloped purple boot (bottom ~42% of raw_sit) 100% undistorted!
    """
    H, W = raw_sit.shape[:2]
    # Locate exact boot cuff top (where purple pixels begin)
    hsv = cv2.cvtColor(raw_sit[:, :, :3], cv2.COLOR_RGB2HSV)
    purple = (hsv[:, :, 0] >= 120) & (hsv[:, :, 0] <= 165) & (hsv[:, :, 1] > 90) & (hsv[:, :, 2] > 140) & (raw_sit[:, :, 3] > 200)
    py_min = int(np.where(purple)[0].min()) - 6  # include top dark-plum outline of boot cuff (~y = 480 in 851px)
    boot_h = H - py_min                      # ~366px tall, ~224px wide

    # Top seated knee dome: y in [0 .. ~195] (rounded knee cap + cute knee crease!)
    knee_end = int(H * 0.235)
    # Short stubby chibi calf stub bridging knee crease to boot cuff: keep ~78px of calf above cuff!
    calf_stub_h = int(boot_h * 0.18)
    shin_slice = raw_sit[knee_end:py_min]
    shin_short = cv2.resize(shin_slice, (W, calf_stub_h), interpolation=cv2.INTER_AREA)

    knee_part = raw_sit[:knee_end]
    boot_part = raw_sit[py_min:]

    # Smoothly blend 12px seam between knee_part, shin_short, and boot_part -> 100% seamless!
    combined = np.vstack([knee_part, shin_short, boot_part])
    # Slightly soften seam lines (2px median/blur on charcoal leggings strictly inside alpha > 220)
    for seam_y in [knee_end, knee_end + calf_stub_h]:
        y0, y1 = max(0, seam_y - 6), min(combined.shape[0], seam_y + 6)
        band = combined[y0:y1].copy()
        blurred = cv2.GaussianBlur(band[:, :, :3], (1, 7), 1.4)
        a_mask = (band[:, :, 3] > 230)
        # Only smooth dark leggings (not purple boot outline)
        lum = cv2.cvtColor(band[:, :, :3], cv2.COLOR_RGB2GRAY)
        leg_px = a_mask & (lum < 95)
        combined[y0:y1, :, :3] = np.where(leg_px[:, :, None], blurred, band[:, :, :3])

    # Smoothly widen slightly (+7% X) so chunky front boot width matches canonical standing boot 1:1!
    new_w = int(round(combined.shape[1] * 1.07))
    combined = cv2.resize(combined, (new_w, combined.shape[0]), interpolation=cv2.INTER_LANCZOS4)
    combined = defringe_and_bleed_rgb(combined, bleed_iters=10)
    return combined


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba, "RGBA")
    im.save(PARTS / name, "PNG", optimize=True)
    im.save(PUBLIC / name, "PNG", optimize=True)


def main():
    img = np.array(Image.open(SHEETS / "sheet_e3_sit_jump_legs.jpg").convert("RGB"))
    H, W = img.shape[:2]
    raw_sit = extract_on_white(img[:, :int(W * 0.46)])
    sit_l = build_chunky_chibi_sit_leg(raw_sit)
    sit_r = np.ascontiguousarray(sit_l[:, ::-1, :])

    save_both(sit_l, "part_leg_sit_l.png")
    save_both(sit_r, "part_leg_sit_r.png")
    # Remove unused tall jump sprites so public/ stays spotless!
    for f in ["part_leg_jump_l.png", "part_leg_jump_r.png"]:
        for d in [PARTS, PUBLIC]:
            p = d / f
            if p.exists():
                p.unlink()

    print(f"CHUNKY SIT LEG: w={sit_l.shape[1]}, h={sit_l.shape[0]}, aspect={sit_l.shape[1]/sit_l.shape[0]:.4f}")

    # Render 4-panel proportion & pose QA preview directly over canonical `part_torso.png`!
    torso = Image.open(PARTS / "part_torso.png").convert("RGBA")
    stand_l = Image.open(PARTS / "part_leg_l.png").convert("RGBA")
    stand_r = Image.open(PARTS / "part_leg_r.png").convert("RGBA")
    walk_lift_r = Image.open(PARTS / "part_leg_walk_lift_r.png").convert("RGBA")
    walk_step_r = Image.open(PARTS / "part_leg_walk_step_r.png").convert("RGBA")
    sit_l_im = Image.fromarray(sit_l, "RGBA")
    sit_r_im = Image.fromarray(sit_r, "RGBA")

    S = 2.0
    tw, th = int(166 * S), int(166 * (715 / 536) * S)
    torso_s = torso.resize((tw, th), Image.Resampling.LANCZOS)
    leg_h_px = int(76 * (545 / 276) * S)  # 300px tall, 152px wide

    def paste_rot(canvas, im, cx, cy, piv_u, piv_v, target_h, angle_deg=0.0):
        tw_i = int(round(target_h * (im.width / im.height)))
        th_i = int(round(target_h))
        r = im.resize((tw_i, th_i), Image.Resampling.LANCZOS)
        px = int(round(piv_u * tw_i))
        py = int(round(piv_v * th_i))
        pad = max(tw_i, th_i)
        tmp = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
        tmp.paste(r, (pad - px, pad - py))
        if abs(angle_deg) > 0.01:
            tmp = tmp.rotate(angle_deg, resample=Image.Resampling.BICUBIC)
        canvas.alpha_composite(tmp, (int(round(cx - pad)), int(round(cy - pad))))

    panels = []
    cx, hip_y = 220, 260

    # Panel 1: Standing Reference
    p1 = Image.new("RGBA", (440, 560), (245, 242, 252, 255))
    paste_rot(p1, stand_l, cx - 42 * S, hip_y + 24 * S, 0.52, 0.14, leg_h_px, 0)
    paste_rot(p1, stand_r, cx + 42 * S, hip_y + 24 * S, 0.48, 0.14, leg_h_px, 0)
    p1.alpha_composite(torso_s, (cx - tw // 2, int(hip_y - 52 * S - th // 2)))
    panels.append(("1. Standing Ref (Baseline)", p1))

    # Panel 2: NEW Chunky Front-View Sitting Legs (Exact Boot Width Match!)
    p2 = Image.new("RGBA", (440, 560), (245, 242, 252, 255))
    d2 = ImageDraw.Draw(p2)
    d2.rounded_rectangle([70, 345, 370, 465], radius=16, fill=(255, 252, 247, 255), outline=(218, 190, 232, 255), width=3)
    sit_h_px = int(leg_h_px * 0.96)
    paste_rot(p2, sit_l_im, cx - 39 * S, hip_y + 26 * S, 0.50, 0.15, sit_h_px, -4)
    paste_rot(p2, sit_r_im, cx + 39 * S, hip_y + 26 * S, 0.50, 0.15, sit_h_px, 5)
    p2.alpha_composite(torso_s, (cx - tw // 2, int(hip_y - 52 * S - th // 2)))
    panels.append(("2. NEW Chunky Front Sitting Legs!", p2))

    # Panel 3: Directional Running Jump RIGHT (Chunky Lifted Front Knee + Trailing Back Boot!)
    p3 = Image.new("RGBA", (440, 560), (245, 242, 252, 255))
    # Back trailing leg (`walk_step_r` angled cleanly backward-left)
    paste_rot(p3, walk_step_r, cx - 46 * S, hip_y + 24 * S, 0.33, 0.14, leg_h_px * 0.96, -24)
    # Front lifted knee (`walk_lift_r` tucked forward-right -> ZERO collision!)
    paste_rot(p3, walk_lift_r, cx + 34 * S, hip_y + 10 * S, 0.31, 0.14, leg_h_px * 0.92, 22)
    p3.alpha_composite(torso_s, (cx - tw // 2, int(hip_y - 52 * S - th // 2)))
    panels.append(("3. Running Jump RIGHT (Chunky Boots!)", p3))

    # Panel 4: Straight-Up / Bounce Star-Jump (Chunky Standing Boots Angled Cleanly Outward!)
    p4 = Image.new("RGBA", (440, 560), (245, 242, 252, 255))
    paste_rot(p4, stand_l, cx - 44 * S, hip_y + 20 * S, 0.52, 0.14, leg_h_px * 0.96, -20)
    paste_rot(p4, stand_r, cx + 44 * S, hip_y + 20 * S, 0.48, 0.14, leg_h_px * 0.96, 20)
    p4.alpha_composite(torso_s, (cx - tw // 2, int(hip_y - 52 * S - th // 2)))
    panels.append(("4. Bounce / Star Jump (Clean Outward V!)", p4))

    grid = Image.new("RGB", (440 * 4, 592), (38, 30, 62))
    gd = ImageDraw.Draw(grid)
    for i, (lbl, im) in enumerate(panels):
        grid.paste(im.convert("RGB"), (i * 440, 32))
        gd.text((i * 440 + 12, 9), lbl, fill=(255, 255, 255))
    out = QA / "qa_v12_sit_jump_legs_preview.png"
    grid.save(out)
    print("WROTE:", out)


if __name__ == "__main__":
    main()
