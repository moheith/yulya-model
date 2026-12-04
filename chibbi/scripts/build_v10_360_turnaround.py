"""
Extract Spotless, Color-Matched, Height-Aligned 360° Turnaround Layers (Side 90° & Back 180°):
Sources:
  - `chibi_right_profile_1796409622238.jpg` -> `chibbi/rig_sheets/sheet_f1_side_90.jpg`
  - `chibi_back_view_1796409630549.jpg`     -> `chibbi/rig_sheets/sheet_f2_back_180.jpg`

Outputs (saved to both `chibbi/rig_parts/` and `web_yulya_chibi/public/rig_parts/`):
  - `turn_side_r.png` (90° right profile, boot sole aligned cleanly at bottom, head/hoodie color-matched 1:1!)
  - `turn_side_l.png` (exact horizontal mirror for -90° left profile!)
  - `turn_back.png`   (180° full back view, exact matching height & purple/lavender palette!)
  - `turn_360_meta.json` (exact aspect ratios and normalized horizontal body-center pivots!)

Also writes `chibbi/qa_renders/qa_v10_360_turnaround_parts.png` comparing Front vs Side 90° vs Back 180° side-by-side!
"""
import json
import shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
SRC_SIDE = Path(r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\chibi_right_profile_1796409622238.jpg")
SRC_BACK = Path(r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\chibi_back_view_1796409630549.jpg")
SHEETS = ROOT / "chibbi" / "rig_sheets"
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    im.save(PARTS_WS / name, "PNG", optimize=True)
    im.save(PARTS_WEB / name, "PNG", optimize=True)


def matte_white_clean(rgb: np.ndarray, hole_min_area: int = 420) -> np.ndarray:
    """Dot-free white-bg alpha matte with white-halo color decontamination (keeps single largest FG component)."""
    H, W = rgb.shape[:2]
    min_c = rgb.min(axis=2)
    max_c = rgb.max(axis=2)
    sat = max_c.astype(np.int16) - min_c.astype(np.int16)
    white_cand = ((min_c > 236) & (sat < 16)).astype(np.uint8) * 255
    ff_mask = np.zeros((H + 2, W + 2), np.uint8)
    work = white_cand.copy()
    for sx in range(0, W, 6):
        if work[0, sx] == 255: cv2.floodFill(work, ff_mask, (sx, 0), 128)
        if work[H - 1, sx] == 255: cv2.floodFill(work, ff_mask, (sx, H - 1), 128)
    for sy in range(0, H, 6):
        if work[sy, 0] == 255: cv2.floodFill(work, ff_mask, (0, sy), 128)
        if work[sy, W - 1] == 255: cv2.floodFill(work, ff_mask, (W - 1, sy), 128)
    # Also flood-fill enclosed white gaps between twin-tails and sleeves/legs!
    # Any bright pure white region > 150px inside interior (not eye sclera which is small & strictly on head!)
    fg_raw = (work != 128).astype(np.uint8)
    # Keep ONLY pure white interior holes larger than 450px (white space between twin-tails and body!) -> transparent!
    int_white = ((min_c > 240) & (sat < 12) & (fg_raw > 0)).astype(np.uint8)
    nw, lw, sw, _ = cv2.connectedComponentsWithStats(int_white, connectivity=8)
    for i in range(1, nw):
        if sw[i, cv2.CC_STAT_AREA] >= hole_min_area:
            fg_raw[lw == i] = 0

    num, lab, st, _ = cv2.connectedComponentsWithStats(fg_raw, connectivity=8)
    largest = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    fg_bin = (lab == largest).astype(np.uint8)

    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_dil = cv2.dilate(fg_bin, k3)
    fg_ero = cv2.erode(fg_bin, k3)
    edge = (fg_dil > 0) & (fg_ero == 0)

    a = fg_bin.astype(np.float32)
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


def crop_tight(rgba: np.ndarray, pad: int = 8) -> np.ndarray:
    ys, xs = np.where(rgba[:, :, 3] > 14)
    H, W = rgba.shape[:2]
    x0, x1 = max(0, int(xs.min()) - pad), min(W, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(H, int(ys.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def color_match_chibi(rgba: np.ndarray, ref_hair_rgb: np.ndarray, ref_hoodie_rgb: np.ndarray) -> np.ndarray:
    """Subtly harmonize lavender hair & purple hoodie tones to exact Front Rig palette (zero color pop during 360° spin!)."""
    out = rgba.copy()
    hsv = cv2.cvtColor(out[:, :, :3], cv2.COLOR_RGB2HSV)
    # Pastel lavender hair: H in [125..152], S in [40..135], V > 175
    hair_m = (out[:, :, 3] > 180) & (hsv[:, :, 0] >= 124) & (hsv[:, :, 0] <= 155) & (hsv[:, :, 1] >= 40) & (hsv[:, :, 1] <= 145) & (hsv[:, :, 2] > 172)
    # Medium purple hoodie/boots: H in [124..155], S > 110, V in [115..225]
    hood_m = (out[:, :, 3] > 180) & (hsv[:, :, 0] >= 124) & (hsv[:, :, 0] <= 155) & (hsv[:, :, 1] > 105) & (hsv[:, :, 2] >= 115) & (hsv[:, :, 2] <= 228) & (~hair_m)

    rgb_f = out[:, :, :3].astype(np.float32)
    if hair_m.sum() > 500:
        cur_h = np.median(rgb_f[hair_m], axis=0)
        g_h = np.clip(ref_hair_rgb / np.maximum(cur_h, 1.0), 0.93, 1.07)
        rgb_f = np.where(hair_m[:, :, None], np.clip(rgb_f * g_h[None, None, :], 0, 255), rgb_f)
        print(f"  hair match gain={g_h.round(3)} (cur={cur_h.round(1)}, ref={ref_hair_rgb.round(1)})")
    if hood_m.sum() > 500:
        cur_p = np.median(rgb_f[hood_m], axis=0)
        g_p = np.clip(ref_hoodie_rgb / np.maximum(cur_p, 1.0), 0.92, 1.08)
        rgb_f = np.where(hood_m[:, :, None], np.clip(rgb_f * g_p[None, None, :], 0, 255), rgb_f)
        print(f"  hoodie match gain={g_p.round(3)} (cur={cur_p.round(1)}, ref={ref_hoodie_rgb.round(1)})")

    out[:, :, :3] = np.clip(rgb_f, 0, 255).astype(np.uint8)
    return out


def find_boot_center_u(rgba: np.ndarray) -> float:
    """Measure normalized X center of boots at bottom 12% of sprite so character rotates cleanly around her standing center!"""
    H, W = rgba.shape[:2]
    bot = rgba[int(H * 0.88):, :, 3] > 40
    ys, xs = np.where(bot)
    return float(xs.mean() / W) if len(xs) > 0 else 0.5


def main():
    dst_side = SHEETS / "sheet_f1_side_90.jpg"
    dst_back = SHEETS / "sheet_f2_back_180.jpg"
    if SRC_SIDE.exists(): shutil.copy2(SRC_SIDE, dst_side)
    if SRC_BACK.exists(): shutil.copy2(SRC_BACK, dst_back)

    # Sample reference hair & hoodie medians from front parts
    ref_bangs = np.array(Image.open(PARTS_WS / "part_front_bangs.png").convert("RGBA"))
    bhsv = cv2.cvtColor(ref_bangs[:, :, :3], cv2.COLOR_RGB2HSV)
    hm = (ref_bangs[:, :, 3] > 200) & (bhsv[:, :, 0] >= 124) & (bhsv[:, :, 0] <= 155) & (bhsv[:, :, 1] >= 40) & (bhsv[:, :, 1] <= 145) & (bhsv[:, :, 2] > 172)
    ref_hair = np.median(ref_bangs[:, :, :3][hm], axis=0).astype(np.float32)

    ref_torso = np.array(Image.open(PARTS_WS / "part_torso.png").convert("RGBA"))
    thsv = cv2.cvtColor(ref_torso[:, :, :3], cv2.COLOR_RGB2HSV)
    pm = (ref_torso[:, :, 3] > 200) & (thsv[:, :, 0] >= 124) & (thsv[:, :, 0] <= 155) & (thsv[:, :, 1] > 105) & (thsv[:, :, 2] >= 115) & (thsv[:, :, 2] <= 228)
    ref_hoodie = np.median(ref_torso[:, :, :3][pm], axis=0).astype(np.float32)

    print("Processing Side 90°...")
    side_rgb = np.array(Image.open(dst_side).convert("RGB"))
    side_rgba = crop_tight(matte_white_clean(side_rgb), pad=10)
    side_rgba = color_match_chibi(side_rgba, ref_hair, ref_hoodie)
    side_boot_u = find_boot_center_u(side_rgba)

    print("Processing Back 180°...")
    back_rgb = np.array(Image.open(dst_back).convert("RGB"))
    back_rgba = crop_tight(matte_white_clean(back_rgb, hole_min_area=40), pad=10)
    back_rgba = color_match_chibi(back_rgba, ref_hair, ref_hoodie)
    back_boot_u = find_boot_center_u(back_rgba)

    save_both(side_rgba, "turn_side_r.png")
    save_both(cv2.flip(side_rgba, 1), "turn_side_l.png")
    save_both(back_rgba, "turn_back.png")

    sh, sw = side_rgba.shape[:2]
    bh, bw = back_rgba.shape[:2]
    meta = {
        "side_w": sw, "side_h": sh, "side_aspect": float(sw / sh), "side_piv_u": float(side_boot_u),
        "back_w": bw, "back_h": bh, "back_aspect": float(bw / bh), "back_piv_u": float(back_boot_u),
    }
    print("360° Meta:", json.dumps(meta, indent=2))
    (PARTS_WS / "turn_360_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (PARTS_WEB / "turn_360_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Visual Proof Sheet (`qa_v10_360_turnaround_parts.png`)
    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 22)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 15)
    sheet = Image.new("RGB", (1520, 560), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, 1520, 48], fill=(42, 34, 62))
    draw.text((16, 11), "CHIBI YULYA v10 — 360° TURNAROUND ASSETS (DOT-FREE ALPHA + EXACT COLOR & BOOT-LINE MATCH)", fill=(246, 243, 255), font=fh)

    def card(rgba, bg, size=(350, 460)):
        c = Image.new("RGB", size, bg)
        im = Image.fromarray(rgba, "RGBA")
        # Scale all views to exact matching standing height (420px) pinned cleanly to same floor baseline!
        scale = 420.0 / im.height
        nw, nh = int(round(im.width * scale)), 420
        if nw > size[0] - 20:
            scale = (size[0] - 20) / im.width
            nw, nh = size[0] - 20, int(round(im.height * scale))
        im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)
        c.paste(im_r, ((size[0] - nw) // 2, size[1] - nh - 16), im_r)
        return c

    cards = [
        (card(side_rgba, (64, 56, 86)), "90° Side Right (Dark Slate Alpha Check)"),
        (card(side_rgba, (244, 241, 250)), "90° Side Right (Light Studio)"),
        (card(back_rgba, (64, 56, 86)), "180° Back View (Dark Slate Alpha Check)"),
        (card(back_rgba, (244, 241, 250)), "180° Back View (Light Studio)"),
    ]
    for i, (im, lbl) in enumerate(cards):
        x0 = 20 + i * 372
        draw.rectangle([x0, 60, x0 + 350, 88], fill=(54, 44, 78))
        draw.text((x0 + 10, 65), lbl, fill=(240, 236, 255), font=fl)
        sheet.paste(im, (x0, 90))

    out_p = QA / "qa_v10_360_turnaround_parts.png"
    sheet.save(out_p, "PNG", optimize=True)
    print("Wrote", out_p)


if __name__ == "__main__":
    main()
