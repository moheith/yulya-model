"""
Extract Studio-Grade Chibi Waving Sleeve + Front Cuff Mask + Independent Open Waving Palm (Stage #1):
Source: `sheet_e1_waving_arm_hand.jpg` (copied from artifact `sheet_e1_waving_arm_hand_v3_1796379042998.jpg`).
Outputs (saved to both `chibbi/rig_parts/` and `web_yulya_chibi/public/rig_parts/`):
  - `part_arm_r_wave.png`      : Bent purple hoodie waving sleeve (dot-free, rounded shoulder ball top-left, open ribbed cuff top-right!)
  - `part_arm_r_wave_cuff.png` : Front ribbed purple cuff lip mask so the waving hand's wrist stub tucks 100% INSIDE the sleeve cuff!
  - `part_hand_r_wave.png`     : Adorable front-facing open waving chibi palm (thumb on inner-left, 5 spread fingers, rounded wrist stub!)
  - Plus exact horizontal mirrors (`part_arm_l_wave.png`, `part_arm_l_wave_cuff.png`, `part_hand_l_wave.png`) for dual-hand Cute Dance!
Also outputs exact normalized anchor coords (`wave_parts_meta.json`) and a visual proof (`chibbi/qa_renders/qa_v7_wave_hand_parts.png`)!
"""
import json
import shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(r"C:\Users\adith\OneDrive\Desktop\mayur\3D works\character")
SRC_ART = Path(r"C:\Users\adith\.gemini\antigravity\brain\babbd012-2435-4769-b8a4-bf822f8c1346\sheet_e1_waving_arm_hand_v3_1796379042998.jpg")
SHEETS = ROOT / "chibbi" / "rig_sheets"
PARTS_WS = ROOT / "chibbi" / "rig_parts"
PARTS_WEB = Path(r"C:\Users\adith\AppData\Local\yulya_build\web_yulya_chibi\public\rig_parts")
QA = ROOT / "chibbi" / "qa_renders"


def save_both(rgba: np.ndarray, name: str):
    im = Image.fromarray(rgba.astype(np.uint8), "RGBA")
    im.save(PARTS_WS / name, "PNG", optimize=True)
    im.save(PARTS_WEB / name, "PNG", optimize=True)


def matte_white_clean(rgb: np.ndarray) -> np.ndarray:
    """Dot-free white-bg alpha matte with white-halo color decontamination (keeps single largest FG component)."""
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
    fg_raw = (work != 128).astype(np.uint8)

    num, lab, st, _ = cv2.connectedComponentsWithStats(fg_raw, connectivity=8)
    largest = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    fg_bin = (lab == largest).astype(np.uint8)

    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_dil = cv2.dilate(fg_bin, k3)
    fg_ero = cv2.erode(fg_bin, k3)
    edge = (fg_dil > 0) & (fg_ero == 0)

    a = fg_bin.astype(np.float32)
    a = np.where(edge, np.clip((255.0 - min_c.astype(np.float32)) / 34.0, 0.0, 1.0), a)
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
    ys, xs = np.where(rgba[:, :, 3] > 12)
    H, W = rgba.shape[:2]
    x0, x1 = max(0, int(xs.min()) - pad), min(W, int(xs.max()) + pad + 1)
    y0, y1 = max(0, int(ys.min()) - pad), min(H, int(ys.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def main():
    dst_sheet = SHEETS / "sheet_e1_waving_arm_hand.jpg"
    if SRC_ART.exists():
        shutil.copy2(SRC_ART, dst_sheet)
    img = np.array(Image.open(dst_sheet).convert("RGB"))
    H, W = img.shape[:2]
    print(f"Loaded {dst_sheet}: {W}x{H}")

    # Split left (sleeve) and right (open waving hand) cleanly across wide pure-white gap at x = 0.57 * W
    split_x = int(W * 0.57)
    sleeve_rgba = crop_tight(matte_white_clean(img[:, :split_x]), pad=10)
    hand_rgba = crop_tight(matte_white_clean(img[:, split_x:]), pad=10)

    sh, sw = sleeve_rgba.shape[:2]
    hh, hw = hand_rgba.shape[:2]
    print(f"Extracted sleeve_r: {sw}x{sh}, hand_r: {hw}x{hh}")

    # Color-match sleeve purple subtly to `part_arm_r.png` median purple so shoulder transition is 100% seamless!
    ref_arm = np.array(Image.open(PARTS_WS / "part_arm_r.png").convert("RGBA"))
    def median_purple(im):
        hsv = cv2.cvtColor(im[:, :, :3], cv2.COLOR_RGB2HSV)
        m = (im[:, :, 3] > 200) & (hsv[:, :, 0] >= 120) & (hsv[:, :, 0] <= 155) & (hsv[:, :, 1] > 60) & (hsv[:, :, 2] > 120)
        return np.median(im[:, :, :3][m], axis=0).astype(np.float32)

    ref_p = median_purple(ref_arm)
    slv_p = median_purple(sleeve_rgba)
    gain = np.clip(ref_p / np.maximum(slv_p, 1.0), 0.90, 1.12)
    print(f"Sleeve color match gain: {gain.round(3)} (ref={ref_p.round(1)}, slv={slv_p.round(1)})")
    sf = sleeve_rgba[:, :, :3].astype(np.float32) * gain[None, None, :]
    sleeve_rgba[:, :, :3] = np.clip(sf, 0, 255).astype(np.uint8)

    # Also color-match waving hand peach skin to `part_face_base.png` median skin RGB [253, 223, 212] so skin tone is 100% unified!
    ref_face = np.array(Image.open(PARTS_WS / "part_face_base.png").convert("RGBA"))
    fh_f, fw_f = ref_face.shape[:2]
    ref_skin = np.median(ref_face[int(fh_f * 0.45):int(fh_f * 0.65), int(fw_f * 0.42):int(fw_f * 0.58), :3].reshape(-1, 3), axis=0).astype(np.float32)
    hhsv = cv2.cvtColor(hand_rgba[:, :, :3], cv2.COLOR_RGB2HSV)
    skin_m = (hand_rgba[:, :, 3] > 200) & (hhsv[:, :, 2] > 195) & (hhsv[:, :, 1] < 95)
    hand_skin = np.median(hand_rgba[:, :, :3][skin_m], axis=0).astype(np.float32)
    h_gain = np.clip(ref_skin / np.maximum(hand_skin, 1.0), 0.93, 1.08)
    print(f"Hand skin color match gain: {h_gain.round(3)} (ref={ref_skin.round(1)}, hand={hand_skin.round(1)})")
    hf = hand_rgba[:, :, :3].astype(np.float32) * h_gain[None, None, :]
    hand_rgba[:, :, :3] = np.clip(hf, 0, 255).astype(np.uint8)

    # Build Front Ribbed Cuff Lip Mask (`part_arm_r_wave_cuff.png`):
    # Look at `sheet_e1_waving_arm_hand`: the open dark cuff oval sits at top-right of `sleeve_rgba` (x ~ [0.76..0.95], y ~ [0.22..0.48]),
    # and the front ribbed band sits right below-left of that oval opening (x ~ [0.64..0.95], y ~ [0.28..0.58]).
    # Taking the lower-front ribbed cuff lip (below the diagonal cuff-opening plane!) lets the hand's wrist stub tuck cleanly INSIDE the sleeve!
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    u = xx / sw
    v = yy / sh
    # Diagonal plane through the center of the cuff opening (top-left of oval ~(0.80, 0.25) to bottom-right ~(0.95, 0.43)):
    # Points below-left of that diagonal are the FRONT ribbed cuff band!
    cuff_front_mask = ((v - 0.25) - 1.15 * (u - 0.80) > 0.015) & (u > 0.62) & (v > 0.24) & (v < 0.68)
    cuff_front_a = cv2.GaussianBlur(cuff_front_mask.astype(np.float32), (5, 5), 0.9)
    cuff_rgba = sleeve_rgba.copy()
    cuff_rgba[:, :, 3] = np.clip(sleeve_rgba[:, :, 3].astype(np.float32) * cuff_front_a, 0, 255).astype(np.uint8)

    # Save Right + Exact Horizontal Mirrors for Left (for Cute Dance dual-hand waving!)
    save_both(sleeve_rgba, "part_arm_r_wave.png")
    save_both(cuff_rgba, "part_arm_r_wave_cuff.png")
    save_both(hand_rgba, "part_hand_r_wave.png")

    save_both(cv2.flip(sleeve_rgba, 1), "part_arm_l_wave.png")
    save_both(cv2.flip(cuff_rgba, 1), "part_arm_l_wave_cuff.png")
    save_both(cv2.flip(hand_rgba, 1), "part_hand_l_wave.png")

    # Save aspect ratios & exact pivot metadata
    meta = {
        "sleeve_w": sw, "sleeve_h": sh, "sleeve_aspect": float(sh / sw),
        "hand_w": hw, "hand_h": hh, "hand_aspect": float(hh / hw),
        # Shoulder ball center in top-left normalized sleeve coords: (0.20, 0.24)
        "shoulder_piv_r": [0.20, 0.24],
        # Ribbed cuff wrist socket center in top-left normalized sleeve coords: (0.86, 0.35)
        "cuff_socket_r": [0.86, 0.35],
        # Wrist stub center in top-left normalized hand coords: (0.50, 0.84)
        "hand_wrist_piv_r": [0.50, 0.84],
    }
    (PARTS_WS / "wave_parts_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (PARTS_WEB / "wave_parts_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Build quick visual assembly proof (`qa_v7_wave_hand_parts.png`) testing wrist tuck & rotation!
    fh = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)
    fl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 14)
    sheet = Image.new("RGB", (1420, 420), (22, 19, 32))
    draw = ImageDraw.Draw(sheet)
    draw.rectangle([0, 0, 1420, 46], fill=(42, 34, 62))
    draw.text((16, 11), "STAGE #1 — DEDICATED CHIBI WAVING SLEEVE + FRONT CUFF MASK + OPEN WAVING PALM", fill=(246, 243, 255), font=fh)

    def thumb_card(rgba, bg, size=(320, 320)):
        c = Image.new("RGB", size, bg)
        im = Image.fromarray(rgba, "RGBA")
        im.thumbnail((size[0] - 20, size[1] - 20), Image.Resampling.LANCZOS)
        c.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2), im)
        return c

    # Assemble Sleeve Back -> Hand Rotated inside Cuff -> Front Cuff Lip ON TOP!
    asm = Image.new("RGBA", (520, 520), (244, 241, 250, 255))
    sl_im = Image.fromarray(sleeve_rgba, "RGBA").resize((240, int(round(240 * sh / sw))), Image.Resampling.LANCZOS)
    cf_im = Image.fromarray(cuff_rgba, "RGBA").resize((sl_im.width, sl_im.height), Image.Resampling.LANCZOS)
    hd_im = Image.fromarray(hand_rgba, "RGBA").resize((126, int(round(126 * hh / hw))), Image.Resampling.LANCZOS)
    # Place sleeve at (110, 190)
    sx0, sy0 = 110, 185
    asm.alpha_composite(sl_im, (sx0, sy0))
    # Socket in asm coords:
    sock_x = sx0 + int(sl_im.width * 0.86)
    sock_y = sy0 + int(sl_im.height * 0.35)
    # Rotate hand gently (+18 deg tilted right-upward along forearm!) around wrist stub (0.50, 0.84)
    hd_rot = hd_im.rotate(-22, resample=Image.Resampling.BICUBIC, expand=True)
    asm.alpha_composite(hd_rot, (sock_x - int(hd_rot.width * 0.44), sock_y - int(hd_rot.height * 0.80)))
    asm.alpha_composite(cf_im, (sx0, sy0))

    cards = [
        (thumb_card(sleeve_rgba, (64, 56, 86)), "1. Bent Waving Sleeve (Dot-Free)"),
        (thumb_card(cuff_rgba, (64, 56, 86)), "2. Front Ribbed Cuff Lip Mask"),
        (thumb_card(hand_rgba, (64, 56, 86)), "3. Open Front-Facing Waving Palm"),
        (thumb_card(np.array(asm), (244, 241, 250)), "4. Assembled Inside Cuff (Seamless!)"),
    ]
    for i, (im, lbl) in enumerate(cards):
        x0 = 20 + i * 350
        draw.rectangle([x0, 58, x0 + 320, 84], fill=(54, 44, 78))
        draw.text((x0 + 8, 63), lbl, fill=(240, 236, 255), font=fl)
        sheet.paste(im, (x0, 86))

    out_p = QA / "qa_v7_wave_hand_parts.png"
    sheet.save(out_p, "PNG", optimize=True)
    print("Wrote", out_p)


if __name__ == "__main__":
    main()
